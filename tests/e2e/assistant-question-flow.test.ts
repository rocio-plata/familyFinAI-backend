// tests/e2e/assistant-question-flow.test.ts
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

describe("Flujo E2E: pregunta al Asistente", () => {
  test("responde con las cifras de los movimientos reales y gasta cuota", { skip }, async () => {
    const app = buildE2eApp();
    let userId: string | undefined;
    let familyId: string | undefined;

    try {
      const registerResponse = await app.inject({
        method: "POST",
        url: "/auth/register",
        payload: {
          email: `e2e-assistant-${Date.now()}@example.com`,
          password: "Sup3rSecreta!",
          displayName: "Persona E2E Asistente",
        },
      });
      assert.equal(registerResponse.statusCode, 201);
      const registered = registerResponse.json();
      userId = registered.userId;
      familyId = registered.defaultFamilyId;
      const authHeader = { authorization: `Bearer ${registered.accessToken}` };

      const category = await app.inject({
        method: "POST",
        url: `/families/${familyId}/categories`,
        headers: authHeader,
        payload: { type: "EXPENSE", name: "Super E2E" },
      });
      assert.equal(category.statusCode, 201);
      for (const amount of [10000, 2500]) {
        const created = await app.inject({
          method: "POST",
          url: `/families/${familyId}/items`,
          headers: authHeader,
          payload: {
            amount,
            categoryId: category.json().id,
            title: "Compra",
            occurredOn: new Date().toISOString(),
          },
        });
        assert.equal(created.statusCode, 201);
      }

      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(
        new Date(),
      );
      const url = `/families/${familyId}/assistant/questions`;
      const asked = await app.inject({
        method: "POST",
        url,
        headers: authHeader,
        payload: { question: "¿Cuánto gastamos este mes?", today },
      });
      assert.equal(asked.statusCode, 200);
      const body = asked.json();
      assert.deepEqual(body.facts[0].amount, { amount: 12500, currency: "CLP" });
      assert.match(body.answer, /\$12\.500/);
      assert.equal(body.usage.used, 1);

      const invalid = await app.inject({
        method: "POST",
        url,
        headers: authHeader,
        payload: { question: "", today },
      });
      assert.equal(invalid.statusCode, 400);
      assert.equal(invalid.json().error, "AI_ASSISTANCE.INVALID_QUESTION");

      const usage = await app.inject({
        method: "GET",
        url: `/families/${familyId}/ai-usage`,
        headers: authHeader,
      });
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
