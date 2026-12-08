// tests/e2e/ai-text-suggestion-flow.test.ts
import assert from "node:assert/strict";
import { after, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import {
  aiUsage,
  suggestions,
} from "../../src/contexts/ai-assistance/infrastructure/persistence/schema.js";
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
import { buildE2eApp } from "./build-e2e-app.js";

// Requiere DATABASE_URL apuntando a un Postgres real con la migración aplicada
// (ver `npm run db:reset`). Se salta automáticamente si no está configurada.
const hasDatabase = Boolean(process.env.DATABASE_URL);
const skip = hasDatabase ? false : "requiere DATABASE_URL";

describe("Flujo E2E: movimiento desde texto con IA", () => {
  test("sugiere desde texto y confirma con medio de pago y observación, de forma idempotente", {
    skip,
  }, async () => {
    const app = buildE2eApp();
    let userId: string | undefined;
    let familyId: string | undefined;

    try {
      const registerResponse = await app.inject({
        method: "POST",
        url: "/auth/register",
        payload: {
          email: `e2e-ai-${Date.now()}@example.com`,
          password: "Sup3rSecreta!",
          displayName: "Persona E2E IA",
        },
      });
      assert.equal(registerResponse.statusCode, 201);
      const registered = registerResponse.json();
      userId = registered.userId;
      familyId = registered.defaultFamilyId;
      const authHeader = { authorization: `Bearer ${registered.accessToken}` };

      const categoryResponse = await app.inject({
        method: "POST",
        url: `/families/${familyId}/categories`,
        headers: authHeader,
        payload: { type: "EXPENSE", name: "Combustible E2E" },
      });
      assert.equal(categoryResponse.statusCode, 201);
      const categoryId = categoryResponse.json().id;

      const paymentMethodResponse = await app.inject({
        method: "POST",
        url: `/families/${familyId}/payment-methods`,
        headers: authHeader,
        payload: { name: "Tarjeta IA E2E" },
      });
      assert.equal(paymentMethodResponse.statusCode, 201);
      const paymentMethodId = paymentMethodResponse.json().id;

      const suggestionResponse = await app.inject({
        method: "POST",
        url: `/families/${familyId}/suggestions/text`,
        headers: authHeader,
        payload: { rawText: "Gasté $25.000 en bencina" },
      });
      assert.equal(suggestionResponse.statusCode, 201);
      const suggestion = suggestionResponse.json();
      assert.equal(suggestion.type, "EXPENSE");
      assert.deepEqual(suggestion.amount, { amount: 25000, currency: "CLP" });

      const confirmRequest = {
        method: "POST" as const,
        url: `/families/${familyId}/suggestions/${suggestion.id}/confirm`,
        headers: authHeader,
        payload: {
          categoryId,
          title: "Bencina",
          amount: 26000,
          paymentMethodId,
          note: "Viaje a la costa",
        },
      };
      const confirmed = await app.inject(confirmRequest);
      assert.equal(confirmed.statusCode, 201);
      const item = confirmed.json();
      assert.equal(item.paymentMethodId, paymentMethodId);
      assert.equal(item.note, "Viaje a la costa");
      assert.deepEqual(item.amount, { amount: 26000, currency: "CLP" });

      const retry = await app.inject(confirmRequest);
      assert.equal(retry.statusCode, 201);
      assert.equal(retry.json().id, item.id);

      const familyItems = await db
        .select()
        .from(financialItems)
        .where(eq(financialItems.familyId, familyId ?? ""));
      assert.equal(familyItems.length, 1);

      const usage = await app.inject({
        method: "GET",
        url: `/families/${familyId}/ai-usage`,
        headers: authHeader,
      });
      assert.equal(usage.statusCode, 200);
      assert.equal(usage.json().used, 1);
    } finally {
      await app.close();
      if (familyId) {
        await db.delete(suggestions).where(eq(suggestions.familyId, familyId));
        await db.delete(financialItems).where(eq(financialItems.familyId, familyId));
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
