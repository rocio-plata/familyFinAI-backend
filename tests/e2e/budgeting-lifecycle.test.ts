// tests/e2e/budgeting-lifecycle.test.ts
import assert from "node:assert/strict";
import { after, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { budgets } from "../../src/contexts/budgeting/infrastructure/persistence/schema.js";
import { families } from "../../src/contexts/family-access/infrastructure/persistence/schema.js";
import {
  categories,
  financialItems,
  paymentMethods,
  userPaymentMethodPreferences,
} from "../../src/contexts/financial-tracking/infrastructure/persistence/schema.js";
import { users } from "../../src/contexts/identity/infrastructure/persistence/schema.js";
import {
  categoryPeriodAggregates,
  paymentMethodPeriodAggregates,
} from "../../src/contexts/reporting/infrastructure/persistence/schema.js";
import { refreshTokens } from "../../src/platform/auth/schema.js";
import { db, pool } from "../../src/platform/db/connection.js";
import { Period } from "../../src/shared-kernel/domain/period.js";
import { buildE2eApp } from "./build-e2e-app.js";

// Requiere DATABASE_URL apuntando a un Postgres real con la migración aplicada
// (ver `npm run db:reset`). Se salta automáticamente si no está configurada.
const hasDatabase = Boolean(process.env.DATABASE_URL);
const skip = hasDatabase ? false : "requiere DATABASE_URL";

describe("Flujo E2E: presupuestos por mes", () => {
  test("crea, copia, convive con movimientos y se limpia al eliminar la categoría", {
    skip,
  }, async () => {
    const app = buildE2eApp();
    const createdUserIds: string[] = [];
    const createdFamilyIds: string[] = [];

    try {
      const email = `e2e-budget-${Date.now()}@example.com`;
      const registerResponse = await app.inject({
        method: "POST",
        url: "/auth/register",
        payload: { email, password: "Sup3rSecreta!", displayName: "Persona Budget E2E" },
      });
      assert.equal(registerResponse.statusCode, 201);
      const { accessToken, defaultFamilyId, userId } = registerResponse.json();
      createdUserIds.push(userId);
      createdFamilyIds.push(defaultFamilyId);

      const call = (method: "GET" | "POST" | "PATCH" | "DELETE", url: string, payload?: object) =>
        app.inject({
          method,
          url: `/families/${defaultFamilyId}${url}`,
          headers: { authorization: `Bearer ${accessToken}` },
          payload,
        });
      const current = Period.current();
      const next = current.next().toString();
      const lockReasons = async () => (await call("GET", "/settings")).json().currencyLockReasons;

      const category = await call("POST", "/categories", {
        type: "EXPENSE",
        name: "Comida Budget",
      });
      assert.equal(category.statusCode, 201);
      const categoryId = category.json().id;

      // gasto previo al presupuesto: eliminarlo después no debe fallar
      const item = await call("POST", "/items", {
        amount: 30000,
        categoryId,
        title: "Supermercado",
        occurredOn: new Date(Date.now() - 60_000).toISOString(),
      });
      assert.equal(item.statusCode, 201);

      const budget = await call("POST", "/budgets", {
        categoryId,
        period: current.toString(),
        amount: 100000,
      });
      assert.equal(budget.statusCode, 201);

      const copy = await call("POST", "/budgets/copy-previous", { period: next });
      assert.equal(copy.statusCode, 201);
      assert.equal(copy.json().budgets.length, 1);
      const repeated = await call("POST", "/budgets/copy-previous", { period: next });
      assert.equal(repeated.json().error, "BUDGETING.BUDGET_PERIOD_NOT_EMPTY");

      assert.equal((await call("DELETE", `/items/${item.json().id}`)).statusCode, 204);
      assert.deepEqual(await lockReasons(), ["ACTIVE_BUDGETS_EXIST"]);

      assert.equal((await call("DELETE", `/categories/${categoryId}`)).statusCode, 204);
      assert.deepEqual((await call("GET", `/budgets?period=${next}`)).json(), []);
      assert.deepEqual(await lockReasons(), []);
    } finally {
      for (const familyId of createdFamilyIds) {
        await db.delete(financialItems).where(eq(financialItems.familyId, familyId));
        await db.delete(budgets).where(eq(budgets.familyId, familyId));
        await db
          .delete(categoryPeriodAggregates)
          .where(eq(categoryPeriodAggregates.familyId, familyId));
        await db
          .delete(paymentMethodPeriodAggregates)
          .where(eq(paymentMethodPeriodAggregates.familyId, familyId));
        await db.delete(categories).where(eq(categories.familyId, familyId));
        await db
          .delete(userPaymentMethodPreferences)
          .where(eq(userPaymentMethodPreferences.familyId, familyId));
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
