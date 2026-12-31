// tests/e2e/family-deletion-flow.test.ts
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, describe, test } from "node:test";
import { pool } from "../../src/platform/db/connection.js";
import { Period } from "../../src/shared-kernel/domain/period.js";
import { buildE2eApp } from "./build-e2e-app.js";

// Requiere DATABASE_URL apuntando a un Postgres real con la migración aplicada
// (ver `npm run db:reset`). Se salta automáticamente si no está configurada.
const skip = process.env.DATABASE_URL ? false : "requiere DATABASE_URL";

type Auth = { authorization: string };

/** Todas las tablas con datos de una familia, también las que se añadan después. */
async function countByTable(familyId: string): Promise<Record<string, number>> {
  const { rows } = await pool.query<{ name: string }>(
    `SELECT table_name AS name FROM information_schema.columns
     WHERE table_schema = 'public' AND column_name = 'family_id' ORDER BY table_name`,
  );
  const counts: Record<string, number> = {};
  for (const { name } of rows) {
    const result = await pool.query(
      `SELECT count(*)::int AS total FROM "${name}" WHERE family_id = $1`,
      [familyId],
    );
    counts[name] = result.rows[0].total;
  }
  return counts;
}

describe("Flujo E2E: cambiar el nombre y eliminar una familia", () => {
  after(async () => {
    if (!skip) await pool.end();
  });

  test("no deja nada de la familia y conserva lo de las demás", { skip }, async () => {
    const app = buildE2eApp();
    const created: { userId: string; auth: Auth; familyIds: string[] }[] = [];

    async function call(
      method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
      url: string,
      auth: Auth,
      status: number,
      payload?: object,
    ) {
      const response = await app.inject({
        method,
        url,
        headers: auth,
        ...(payload ? { payload } : {}),
      });
      assert.equal(response.statusCode, status, `${method} ${url}: ${response.body}`);
      return response.body ? response.json() : null;
    }

    async function register(label: string) {
      const email = `e2e-deletion-${label}-${randomUUID()}@example.com`;
      const response = await app.inject({
        method: "POST",
        url: "/auth/register",
        payload: { email, password: "Sup3rSecreta!", displayName: `${label} E2E` },
      });
      assert.equal(response.statusCode, 201);
      const { userId, defaultFamilyId, accessToken } = response.json();
      const user = {
        userId,
        email,
        defaultFamilyId,
        auth: { authorization: `Bearer ${accessToken}` },
        familyIds: [defaultFamilyId],
      };
      created.push(user);
      return user;
    }

    async function partFor(familyId: string, auth: Auth, type: "EXPENSE" | "INCOME") {
      const category = await call("POST", `/families/${familyId}/categories`, auth, 201, {
        type,
        name: `Transferencias E2E ${type}`,
      });
      const [method] = await call("GET", `/families/${familyId}/payment-methods`, auth, 200);
      return { categoryId: category.id, tagId: null, paymentMethodId: method.id };
    }

    try {
      const ana = await register("ana");
      const ben = await register("ben");
      const personal = ana.defaultFamilyId;
      const { id: home } = await call("POST", "/families", ana.auth, 201, { name: "Casa E2E" });
      ana.familyIds.push(home);

      // datos de todos los tipos en la familia que se va a eliminar
      const accepted = await call("POST", `/families/${home}/invitations`, ana.auth, 201, {
        email: ben.email,
        role: "MEMBER",
      });
      await call("POST", `/invitations/${accepted.id}/accept`, ben.auth, 204);
      await call("POST", `/families/${home}/invitations`, ana.auth, 201, {
        email: `pendiente-${randomUUID()}@example.com`,
        role: "MEMBER",
      });
      const own = await partFor(home, ana.auth, "EXPENSE");
      const counterpart = await partFor(personal, ana.auth, "INCOME");
      const transferId = randomUUID();
      await call("POST", `/families/${home}/transfers`, ana.auth, 201, {
        id: transferId,
        direction: "OUT",
        counterpartFamilyId: personal,
        amount: 50000,
        currency: "CLP",
        title: "Aporte",
        occurredOn: "2026-04-10T12:00:00.000Z",
        own,
        counterpart,
      });
      await call("POST", `/families/${home}/budgets`, ana.auth, 201, {
        categoryId: own.categoryId,
        period: Period.current().toString(),
        amount: 100000,
        currency: "CLP",
      });
      await call("POST", `/families/${home}/suggestions/text`, ana.auth, 201, {
        rawText: "Gasté 5000 en pan",
      });
      // lo que esta prueba no puede crear por la API
      await pool.query(
        `INSERT INTO merchant_category_history (id, family_id, merchant_name, category_id)
         VALUES ($1, $2, 'Comercio E2E', $3)`,
        [randomUUID(), home, own.categoryId],
      );
      await pool.query(
        `INSERT INTO budget_configurations
           (id, family_id, category_id, default_amount_minor, default_currency)
         VALUES ($1, $2, $3, 1000, 'CLP')`,
        [randomUUID(), home, own.categoryId],
      );
      await pool.query(
        `INSERT INTO budget_period_statuses
           (id, family_id, category_id, period, limit_amount_minor, currency)
         VALUES ($1, $2, $3, '2026-04', 1000, 'CLP')`,
        [randomUUID(), home, own.categoryId],
      );
      const before = await countByTable(home);
      for (const [table, total] of Object.entries(before)) {
        assert.ok(total > 0, `la prueba no tiene datos en ${table}`);
      }
      const personalBefore = await countByTable(personal);

      // nombre
      await call("PATCH", `/families/${home}`, ben.auth, 403, { name: "De Ben" });
      await call("PATCH", `/families/${home}`, ana.auth, 204, { name: "Casa nueva" });
      const seenByBen = await call("GET", "/me/families", ben.auth, 200);
      assert.ok(seenByBen.some(({ name }: { name: string }) => name === "Casa nueva"));

      // riesgos y confirmación
      const impact = await call("GET", `/families/${home}/deletion-impact`, ana.auth, 200);
      assert.deepEqual(impact, {
        items: before.financial_items,
        budgets: before.budgets,
        categories: before.categories,
        paymentMethods: before.payment_methods,
        members: 2,
        transfers: 1,
      });
      const deletion = `/families/${home}/deletion`;
      await call("POST", deletion, ben.auth, 403, { confirmationName: "Casa nueva" });
      await call("POST", deletion, ana.auth, 409, { confirmationName: "Casa E2E" });
      assert.deepEqual(await countByTable(home), before);

      await call("POST", deletion, ana.auth, 204, { confirmationName: "Casa nueva" });
      for (const [table, total] of Object.entries(await countByTable(home))) {
        assert.equal(total, 0, `quedan datos en ${table}`);
      }
      assert.deepEqual(await countByTable(personal), personalBefore);
      await call("GET", `/families/${home}/items`, ana.auth, 403);
      await call("GET", `/families/${home}/items`, ben.auth, 403);

      // la parte de la otra familia sigue como un movimiento normal
      const [kept] = await call("GET", `/families/${personal}/items`, ana.auth, 200);
      assert.deepEqual(kept.transfer, {
        id: transferId,
        direction: "IN",
        counterpartFamilyName: "Casa nueva",
        counterpartFamilyDeleted: true,
        counterpartFamilyId: null,
        linked: false,
        canManage: true,
      });
      const item = `/families/${personal}/items/${kept.id}`;
      const edited = await call("PATCH", item, ana.auth, 200, { title: "Aporte antiguo" });
      assert.equal(edited.title, "Aporte antiguo");
      await call("DELETE", item, ana.auth, 204);
    } finally {
      for (const { userId, auth, familyIds } of created) {
        const mine: { familyId: string; name: string }[] = (
          await app.inject({ method: "GET", url: "/me/families", headers: auth })
        ).json();
        for (const { familyId, name } of mine.filter((one) => familyIds.includes(one.familyId))) {
          await app.inject({
            method: "POST",
            url: `/families/${familyId}/deletion`,
            headers: auth,
            payload: { confirmationName: name },
          });
        }
        await pool.query("DELETE FROM refresh_tokens WHERE user_id = $1", [userId]);
        await pool.query("DELETE FROM users WHERE id = $1", [userId]);
      }
      await app.close();
    }
  });
});
