// tests/unit/contexts/ai-assistance/infrastructure/assistant.routes.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import Fastify from "fastify";
import { AskFinancialQuestionUseCase } from "../../../../../src/contexts/ai-assistance/application/commands/ask-financial-question.usecase.js";
import { AiUsagePolicy } from "../../../../../src/contexts/ai-assistance/application/services/ai-usage-policy.js";
import { AIProviderUnavailableError } from "../../../../../src/contexts/ai-assistance/domain/errors/ai-provider-unavailable.error.js";
import { registerAiAssistanceRoutes } from "../../../../../src/contexts/ai-assistance/infrastructure/http/ai-assistance.routes.js";
import { InMemoryAiUsageRepository } from "../../../../../src/contexts/ai-assistance/infrastructure/persistence/in-memory-ai-usage.repository.js";
import { FakeFinancialQuestionModel } from "../../../../../src/contexts/ai-assistance/infrastructure/providers/fake-financial-question-model.adapter.js";
import { FamilyId } from "../../../../../src/contexts/family-access/domain/value-objects/family-id.js";
import { UserId } from "../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { registerErrorHandler } from "../../../../../src/platform/http/error-handler.js";
import {
  InMemoryAssistantData,
  item,
  ScriptedQuestionModel,
} from "../doubles/in-memory-assistant-data.js";

const familyId = FamilyId.generate();
const userId = UserId.generate();

async function createApp(
  options: { authenticated?: boolean; failProvider?: boolean; limit?: number } = {},
) {
  const usage = new AiUsagePolicy(new InMemoryAiUsageRepository(), {
    dailyLimit: options.limit ?? 30,
  });
  const data = new InMemoryAssistantData([item({ amount: 12_000, day: "2026-12-03" })]);
  const model = options.failProvider
    ? new ScriptedQuestionModel(new AIProviderUnavailableError())
    : new FakeFinancialQuestionModel();
  const app = Fastify({ logger: false });
  registerErrorHandler(app);
  await registerAiAssistanceRoutes(app, {
    authenticate: async (request, reply) => {
      if (options.authenticated === false)
        return reply.code(401).send({ error: "AUTH.MISSING_TOKEN" });
      request.userId = userId;
    },
    requireFamilyMembership: () => async () => undefined,
    askFinancialQuestionUseCase: new AskFinancialQuestionUseCase(data, model, usage),
    aiUsagePolicy: usage,
  } as unknown as Parameters<typeof registerAiAssistanceRoutes>[1]);
  await app.ready();
  return app;
}

const url = `/families/${familyId}/assistant/questions`;
const payload = { question: "¿Cuánto gastamos este mes?", today: "2026-12-12" };

describe("POST /families/:familyId/assistant/questions", () => {
  test("responde 200 con answer, facts y usage", async () => {
    const app = await createApp();

    const response = await app.inject({ method: "POST", url, payload });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.match(body.answer, /\$12\.000/);
    assert.deepEqual(body.facts[0].amount, { amount: 12_000, currency: "CLP" });
    assert.equal(body.usage.used, 1);
    assert.equal(body.usage.limit, 30);
  });

  test("exige autenticación", async () => {
    const app = await createApp({ authenticated: false });

    const response = await app.inject({ method: "POST", url, payload });

    assert.equal(response.statusCode, 401);
  });

  test("una pregunta vacía, larga o con history mal formado responde 400 INVALID_QUESTION", async () => {
    const app = await createApp();
    for (const body of [
      { ...payload, question: "" },
      { ...payload, question: "a".repeat(501) },
      { ...payload, today: "ayer" },
      { ...payload, history: [{ role: "BOT", content: "hola" }] },
      { today: payload.today },
    ]) {
      const response = await app.inject({ method: "POST", url, payload: body });
      assert.equal(response.statusCode, 400);
      assert.equal(response.json().error, "AI_ASSISTANCE.INVALID_QUESTION");
    }
  });

  test("con la cuota agotada responde 429 con details", async () => {
    const app = await createApp({ limit: 1 });
    await app.inject({ method: "POST", url, payload });

    const response = await app.inject({ method: "POST", url, payload });

    assert.equal(response.statusCode, 429);
    assert.equal(response.json().error, "AI_ASSISTANCE.USAGE_LIMIT_EXCEEDED");
    assert.equal(response.json().details.limit, 1);
  });

  test("si el proveedor falla responde 503", async () => {
    const app = await createApp({ failProvider: true });

    const response = await app.inject({ method: "POST", url, payload });

    assert.equal(response.statusCode, 503);
    assert.equal(response.json().error, "AI_ASSISTANCE.PROVIDER_UNAVAILABLE");
  });
});
