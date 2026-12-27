// tests/e2e/transfer-flow.test.ts
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, describe, test } from "node:test";
import { eq, inArray } from "drizzle-orm";
import { families } from "../../src/contexts/family-access/infrastructure/persistence/schema.js";
import {
  categories,
  financialItems,
  paymentMethods,
  transfers,
  userPaymentMethodPreferences,
} from "../../src/contexts/financial-tracking/infrastructure/persistence/schema.js";
import { users } from "../../src/contexts/identity/infrastructure/persistence/schema.js";
import {
  categoryPeriodAggregates,
  paymentMethodPeriodAggregates,
} from "../../src/contexts/reporting/infrastructure/persistence/schema.js";
import { refreshTokens } from "../../src/platform/auth/schema.js";
import { db, pool } from "../../src/platform/db/connection.js";
import { buildE2eApp } from "./build-e2e-app.js";

// Requiere DATABASE_URL apuntando a un Postgres real con la migración aplicada
// (ver `npm run db:reset`). Se salta automáticamente si no está configurada.
const hasDatabase = Boolean(process.env.DATABASE_URL);
const skip = hasDatabase ? false : "requiere DATABASE_URL";

type Auth = { authorization: string };
type Named = { id: string; name: string };

describe("Flujo E2E: transferencias entre familias", () => {
  test("crea, edita, protege, separa y elimina las dos partes", { skip }, async () => {
    const app = buildE2eApp();
    const createdUserIds: string[] = [];
    const createdFamilyIds: string[] = [];

    async function call(
      method: "GET" | "POST" | "PATCH" | "DELETE",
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
      const email = `e2e-transfer-${label}-${Date.now()}@example.com`;
      const response = await app.inject({
        method: "POST",
        url: "/auth/register",
        payload: { email, password: "Sup3rSecreta!", displayName: `${label} E2E` },
      });
      assert.equal(response.statusCode, 201);
      const { userId, defaultFamilyId, accessToken } = response.json();
      createdUserIds.push(userId);
      createdFamilyIds.push(defaultFamilyId);
      const auth: Auth = { authorization: `Bearer ${accessToken}` };
      return { userId, defaultFamilyId, email, auth };
    }

    async function partFor(familyId: string, auth: Auth, type: "EXPENSE" | "INCOME") {
      const category = await call("POST", `/families/${familyId}/categories`, auth, 201, {
        type,
        name: `Transferencias E2E ${type}`,
      });
      const methods: Named[] = await call(
        "GET",
        `/families/${familyId}/payment-methods`,
        auth,
        200,
      );
      const paymentMethodId = methods.find((method) => method.name === "Transferencia")?.id;
      assert.ok(paymentMethodId);
      return { categoryId: category.id, tagId: null, paymentMethodId };
    }

    try {
      const ana = await register("ana");
      const ben = await register("ben");
      const home = ana.defaultFamilyId;

      async function breakdown(familyId: string, type: "EXPENSE" | "INCOME", categoryId: string) {
        const entries: { categoryId: string; amount: { amount: number } }[] = await call(
          "GET",
          `/families/${familyId}/reports/breakdown?period=2026-04&type=${type}`,
          ana.auth,
          200,
        );
        return entries.find((entry) => entry.categoryId === categoryId)?.amount.amount ?? 0;
      }

      const personal = (
        await call("POST", "/families", ana.auth, 201, {
          name: "Personal E2E",
          defaultCurrency: "CLP",
        })
      ).id;
      createdFamilyIds.push(personal);
      // Ben es propietario de «home», para que Ana pueda salir después
      const invitation = await call("POST", `/families/${home}/invitations`, ana.auth, 201, {
        email: ben.email,
        role: "OWNER",
      });
      await call("POST", `/invitations/${invitation.id}/accept`, ben.auth, 204);

      const own = await partFor(home, ana.auth, "EXPENSE");
      const counterpart = await partFor(personal, ana.auth, "INCOME");
      const newTransfer = () => ({
        id: randomUUID(),
        direction: "OUT",
        counterpartFamilyId: personal,
        amount: 50000,
        currency: "CLP",
        title: "Arriendo",
        occurredOn: "2026-04-10T12:00:00.000Z",
        own,
        counterpart,
      });

      // crear, con envíos repetidos a la vez: una sola transferencia
      const body = newTransfer();
      const homeTransfers = `/families/${home}/transfers`;
      await Promise.all([1, 2, 3].map(() => call("POST", homeTransfers, ana.auth, 201, body)));
      const homeItems = await call("GET", `/families/${home}/items`, ana.auth, 200);
      const personalItems = await call("GET", `/families/${personal}/items`, ana.auth, 200);
      assert.equal(homeItems.length, 1);
      assert.equal(personalItems.length, 1);
      assert.equal(homeItems[0].type, "EXPENSE");
      assert.equal(personalItems[0].type, "INCOME");
      assert.equal(homeItems[0].transfer.counterpartFamilyName, "Personal E2E");
      assert.equal(personalItems[0].transfer.direction, "IN");
      assert.equal(await breakdown(home, "EXPENSE", own.categoryId), 50000);
      assert.equal(await breakdown(personal, "INCOME", counterpart.categoryId), 50000);

      // Ben solo está en una familia: ve su parte, sin ids de la otra, y no puede cambiarla
      const transferUrl = `${homeTransfers}/${body.id}`;
      const itemUrl = `/families/${home}/items/${homeItems[0].id}`;
      const [seenByBen] = await call("GET", `/families/${home}/items`, ben.auth, 200);
      assert.equal(seenByBen.transfer.counterpartFamilyId, null);
      assert.equal(seenByBen.transfer.canManage, false);
      await call("GET", transferUrl, ben.auth, 403);
      await call("PATCH", transferUrl, ben.auth, 403, { title: "Otro" });
      await call("DELETE", transferUrl, ben.auth, 403);

      // editar las dos partes a la vez; las rutas de movimientos no cambian una sola
      const edited = await call("PATCH", transferUrl, ana.auth, 200, {
        amount: 70000,
        currency: "CLP",
        note: "Abril",
      });
      assert.equal(edited.own.amount.amount, 70000);
      assert.equal(edited.counterpart.amount.amount, 70000);
      assert.equal(edited.counterpart.note, "Abril");
      assert.equal(await breakdown(home, "EXPENSE", own.categoryId), 70000);
      assert.equal(await breakdown(personal, "INCOME", counterpart.categoryId), 70000);
      for (const auth of [ana.auth, ben.auth]) {
        const rejected = await call("PATCH", itemUrl, auth, 409, { title: "Otro" });
        assert.equal(rejected.error, "FINANCIAL_TRACKING.ITEM_BELONGS_TO_TRANSFER");
        await call("DELETE", itemUrl, auth, 409);
      }

      // eliminar las dos partes desde la otra familia
      await call("DELETE", `/families/${personal}/transfers/${body.id}`, ana.auth, 204);
      assert.deepEqual(await call("GET", `/families/${home}/items`, ana.auth, 200), []);
      assert.deepEqual(await call("GET", `/families/${personal}/items`, ana.auth, 200), []);
      assert.equal(await breakdown(home, "EXPENSE", own.categoryId), 0);
      assert.equal(await breakdown(personal, "INCOME", counterpart.categoryId), 0);

      // al salir la única persona en común, cada parte queda independiente
      const second = newTransfer();
      const created = await call("POST", homeTransfers, ana.auth, 201, second);
      await call("DELETE", `/families/${home}/members/${ana.userId}`, ana.auth, 204);
      const [separated] = await call("GET", `/families/${home}/items`, ben.auth, 200);
      assert.equal(separated.transfer.linked, false);
      assert.equal(separated.transfer.canManage, true);
      await call("PATCH", `/families/${home}/items/${created.own.id}`, ben.auth, 200, {
        title: "Solo en casa",
      });
      const [untouched] = await call("GET", `/families/${personal}/items`, ana.auth, 200);
      assert.equal(untouched.title, "Arriendo");

      // Ana vuelve: las partes ya son distintas y no se unen de nuevo
      const back = await call("POST", `/families/${home}/invitations`, ben.auth, 201, {
        email: ana.email,
        role: "MEMBER",
      });
      await call("POST", `/invitations/${back.id}/accept`, ana.auth, 204);
      const [still] = await call("GET", `/families/${home}/items`, ana.auth, 200);
      assert.equal(still.transfer.linked, false);
      await call("DELETE", `${homeTransfers}/${second.id}`, ana.auth, 403);
      await call("DELETE", `/families/${home}/items/${created.own.id}`, ana.auth, 204);
      assert.equal((await call("GET", `/families/${personal}/items`, ana.auth, 200)).length, 1);
    } finally {
      for (const familyId of createdFamilyIds) {
        await db.delete(financialItems).where(eq(financialItems.familyId, familyId));
      }
      if (createdFamilyIds.length > 0) {
        await db.delete(transfers).where(inArray(transfers.sourceFamilyId, createdFamilyIds));
      }
      for (const familyId of createdFamilyIds) {
        await db
          .delete(categoryPeriodAggregates)
          .where(eq(categoryPeriodAggregates.familyId, familyId));
        await db
          .delete(paymentMethodPeriodAggregates)
          .where(eq(paymentMethodPeriodAggregates.familyId, familyId));
        await db
          .delete(userPaymentMethodPreferences)
          .where(eq(userPaymentMethodPreferences.familyId, familyId));
        await db.delete(categories).where(eq(categories.familyId, familyId));
        await db.delete(paymentMethods).where(eq(paymentMethods.familyId, familyId));
        await db.delete(families).where(eq(families.id, familyId));
      }
      for (const userId of createdUserIds) {
        await db.delete(refreshTokens).where(eq(refreshTokens.userId, userId));
        await db.delete(users).where(eq(users.id, userId));
      }
    }
  });
});

after(async () => {
  if (!hasDatabase) return;
  await pool.end();
});
