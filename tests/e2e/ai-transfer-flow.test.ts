// tests/e2e/ai-transfer-flow.test.ts
import assert from "node:assert/strict";
import { after, describe, test } from "node:test";
import { eq, inArray } from "drizzle-orm";
import {
  aiUsage,
  suggestions,
} from "../../src/contexts/ai-assistance/infrastructure/persistence/schema.js";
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

describe("Flujo E2E: transferencia desde texto con IA", () => {
  test("sugiere, confirma una sola vez y sirve de base para la siguiente", { skip }, async () => {
    const app = buildE2eApp();
    let userId: string | undefined;
    const familyIds: string[] = [];
    let headers: { authorization?: string } = {};

    async function call(method: "GET" | "POST", url: string, status: number, payload?: object) {
      const response = await app.inject({
        method,
        url,
        headers,
        ...(payload ? { payload } : {}),
      });
      assert.equal(response.statusCode, status, `${method} ${url}: ${response.body}`);
      return response.body ? response.json() : null;
    }

    async function partFor(familyId: string, type: "EXPENSE" | "INCOME") {
      const category = await call("POST", `/families/${familyId}/categories`, 201, {
        type,
        name: `Transferencias E2E ${type}`,
      });
      const [method] = await call("GET", `/families/${familyId}/payment-methods`, 200);
      return { categoryId: category.id, tagId: null, paymentMethodId: method.id };
    }

    try {
      const registered = await call("POST", "/auth/register", 201, {
        email: `e2e-ai-transfer-${Date.now()}@example.com`,
        password: "Sup3rSecreta!",
        displayName: "Persona E2E",
      });
      userId = registered.userId;
      const home: string = registered.defaultFamilyId;
      familyIds.push(home);
      headers = { authorization: `Bearer ${registered.accessToken}` };
      const other = await call("POST", "/families", 201, {
        name: "Cabaña E2E",
        defaultCurrency: "CLP",
      });
      familyIds.push(other.id);
      const own = await partFor(home, "EXPENSE");
      const counterpart = await partFor(other.id, "INCOME");
      const latestUrl = `/families/${home}/transfers/latest?direction=OUT&counterpartFamilyId=${other.id}`;
      assert.equal(await call("GET", latestUrl, 204), null);

      const suggestion = await call("POST", `/families/${home}/suggestions/text`, 201, {
        rawText: "Pasé 50.000 a cabaña e2e para el arriendo",
        supportsTransfers: true,
      });
      assert.deepEqual(suggestion.transfer, {
        direction: "OUT",
        counterpartFamilyId: other.id,
        issue: null,
      });
      const [pending] = await call("GET", `/families/${home}/suggestions`, 200);
      assert.deepEqual(pending.transfer, suggestion.transfer);

      // confirmaciones a la vez y un reintento: una sola transferencia
      const confirmUrl = `/families/${home}/suggestions/${suggestion.id}/confirm`;
      const { categoryId, paymentMethodId } = own;
      const body = {
        categoryId,
        paymentMethodId,
        title: "Arriendo",
        transfer: { direction: "OUT", counterpartFamilyId: other.id, counterpart },
      };
      const confirmed = await Promise.all([1, 2, 3].map(() => call("POST", confirmUrl, 201, body)));
      for (const transfer of [...confirmed, await call("POST", confirmUrl, 201, body)]) {
        assert.equal(transfer.id, suggestion.id);
        assert.equal(transfer.own.id, confirmed[0].own.id);
      }
      assert.equal((await call("GET", `/families/${home}/items`, 200)).length, 1);
      assert.equal((await call("GET", `/families/${other.id}/items`, 200)).length, 1);
      assert.deepEqual(await call("GET", `/families/${home}/suggestions`, 200), []);

      const latest = await call("GET", latestUrl, 200);
      assert.equal(latest.id, suggestion.id);
      assert.equal(latest.counterpart.categoryId, counterpart.categoryId);
      assert.equal((await call("GET", `/families/${home}/ai-usage`, 200)).used, 1);
    } finally {
      await app.close();
      for (const familyId of familyIds) {
        await db.delete(suggestions).where(eq(suggestions.familyId, familyId));
        await db.delete(financialItems).where(eq(financialItems.familyId, familyId));
      }
      if (familyIds.length > 0) {
        await db.delete(transfers).where(inArray(transfers.sourceFamilyId, familyIds));
      }
      for (const familyId of familyIds) {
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
      if (userId) {
        await db.delete(aiUsage).where(eq(aiUsage.userId, userId));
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
