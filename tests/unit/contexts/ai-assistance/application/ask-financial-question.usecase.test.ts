// tests/unit/contexts/ai-assistance/application/ask-financial-question.usecase.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { AskFinancialQuestionUseCase } from "../../../../../src/contexts/ai-assistance/application/commands/ask-financial-question.usecase.js";
import { AiUsagePolicy } from "../../../../../src/contexts/ai-assistance/application/services/ai-usage-policy.js";
import { AIProviderUnavailableError } from "../../../../../src/contexts/ai-assistance/domain/errors/ai-provider-unavailable.error.js";
import { AiUsageLimitExceededError } from "../../../../../src/contexts/ai-assistance/domain/errors/ai-usage-limit-exceeded.error.js";
import type {
  AssistantPlan,
  AssistantQuery,
} from "../../../../../src/contexts/ai-assistance/domain/ports/financial-question-model.port.js";
import { AssistantQuestion } from "../../../../../src/contexts/ai-assistance/domain/value-objects/assistant-question.js";
import { InMemoryAiUsageRepository } from "../../../../../src/contexts/ai-assistance/infrastructure/persistence/in-memory-ai-usage.repository.js";
import { FakeFinancialQuestionModel } from "../../../../../src/contexts/ai-assistance/infrastructure/providers/fake-financial-question-model.adapter.js";
import { FamilyId } from "../../../../../src/contexts/family-access/domain/value-objects/family-id.js";
import { UserId } from "../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import {
  ANA_ID,
  FOOD_ID,
  InMemoryAssistantData,
  item,
  LUIS_ID,
  ScriptedQuestionModel,
  TRANSPORT_ID,
} from "../doubles/in-memory-assistant-data.js";

const familyId = FamilyId.generate();
const userId = UserId.generate();
const TODAY = "2026-12-12";

function query(overrides: Partial<AssistantQuery> = {}): AssistantQuery {
  return {
    kind: "TOTAL",
    type: "EXPENSE",
    from: "2026-12-01",
    to: TODAY,
    compareFrom: null,
    compareTo: null,
    categoryName: null,
    tagName: null,
    paymentMethodName: null,
    memberName: null,
    limit: null,
    ...overrides,
  };
}

const queryPlan = (...queries: AssistantQuery[]): AssistantPlan => ({
  outcome: "QUERY",
  queries,
});

function ask(question: string, extra: { history?: unknown } = {}) {
  return AssistantQuestion.create({ question, today: TODAY, ...extra });
}

describe("AskFinancialQuestionUseCase", () => {
  let usage: AiUsagePolicy;

  beforeEach(() => {
    usage = new AiUsagePolicy(new InMemoryAiUsageRepository(), { dailyLimit: 3 });
  });

  function useCase(data: InMemoryAssistantData, model: ScriptedQuestionModel) {
    return new AskFinancialQuestionUseCase(data, model, usage);
  }

  const input = (question = "¿Cuánto gastamos?") => ({
    familyId,
    requestedBy: userId,
    question: ask(question),
  });

  test("responde con cifras calculadas sobre los movimientos y devuelve la cuota", async () => {
    const data = new InMemoryAssistantData([
      item({ amount: 100_000, day: "2026-12-02" }),
      item({ amount: 186_450, day: "2026-12-10", categoryId: TRANSPORT_ID }),
      item({ amount: 999_999, day: "2026-11-30" }),
      item({ amount: 50_000, type: "INCOME", day: "2026-12-05" }),
    ]);
    const model = new ScriptedQuestionModel(queryPlan(query()), "Llevan {{f1}} en gastos.");

    const result = await useCase(data, model).execute(input());

    assert.equal(result.answer, "Llevan $286.450 en gastos.");
    assert.equal(result.facts.length, 1);
    assert.deepEqual(result.facts[0]?.amount, { amount: 286_450, currency: "CLP" });
    assert.equal(result.facts[0]?.from, "2026-12-01");
    assert.equal(result.facts[0]?.type, "EXPENSE");
    assert.equal(result.usage.used, 1);
    assert.equal(result.usage.remaining, 2);
  });

  test("filtra por categoría, incluida una archivada, y resuelve el nombre sin tildes ni mayúsculas", async () => {
    const data = new InMemoryAssistantData([
      item({ amount: 4000, categoryId: TRANSPORT_ID }),
      item({ amount: 9000 }),
    ]);
    const model = new ScriptedQuestionModel(queryPlan(query({ categoryName: "transporte" })));

    const result = await useCase(data, model).execute(input());

    assert.equal(result.facts[0]?.amount.amount, 4000);
    assert.equal(result.facts[0]?.categoryId, TRANSPORT_ID);
  });

  test("por miembro suma solo sus movimientos y expone su id", async () => {
    const data = new InMemoryAssistantData([
      item({ amount: 3000, memberId: ANA_ID }),
      item({ amount: 7000, memberId: LUIS_ID }),
    ]);
    const model = new ScriptedQuestionModel(queryPlan(query({ memberName: "ana" })));

    const result = await useCase(data, model).execute(input("¿Cuánto gastó Ana?"));

    assert.equal(result.facts[0]?.amount.amount, 3000);
    assert.equal(result.facts[0]?.memberId, ANA_ID);
  });

  test("un nombre de miembro que no existe se explica en la respuesta, sin cifras y gastando cuota", async () => {
    const model = new ScriptedQuestionModel(queryPlan(query({ memberName: "Pedro" })));

    const result = await useCase(new InMemoryAssistantData([item({})]), model).execute(input());

    assert.match(result.answer, /No encontré ningún miembro llamado «Pedro»/);
    assert.deepEqual(result.facts, []);
    assert.equal(result.usage.used, 1);
    assert.equal(model.composeRequests.length, 0);
  });

  test("un miembro que ya no está cuenta en el total de la familia y se agrupa como Ex-miembro", async () => {
    const data = new InMemoryAssistantData([
      item({ amount: 2000, memberId: ANA_ID }),
      item({ amount: 5000, memberId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1" }),
    ]);
    const model = new ScriptedQuestionModel(queryPlan(query({ kind: "BY_MEMBER" })), "{{f1}}");

    const result = await useCase(data, model).execute(input("¿Quién registró más?"));

    assert.equal(result.facts[0]?.label.includes("Ex-miembro"), true);
    assert.equal(result.facts[0]?.amount.amount, 5000);
    assert.equal(result.facts[0]?.percentage, 71.4);
  });

  test("la pregunta que no se puede responder es una respuesta normal sin facts que gasta cuota", async () => {
    const model = new ScriptedQuestionModel({
      outcome: "UNANSWERABLE",
      message: "Solo puedo responder sobre las finanzas de tu familia.",
    });

    const result = await useCase(new InMemoryAssistantData(), model).execute(input("¿Quién ganó?"));

    assert.equal(result.answer, "Solo puedo responder sobre las finanzas de tu familia.");
    assert.deepEqual(result.facts, []);
    assert.equal(result.usage.used, 1);
  });

  test("descarta el mensaje del modelo si trae una cifra propia", async () => {
    const model = new ScriptedQuestionModel({
      outcome: "CLARIFY",
      message: "Gastaron más o menos $300.000, ¿te refieres a eso?",
    });

    const result = await useCase(new InMemoryAssistantData(), model).execute(input());

    assert.equal(result.answer.includes("300"), false);
    assert.deepEqual(result.facts, []);
  });

  test("rechaza como proveedor no disponible una respuesta con una cifra escrita por el modelo", async () => {
    const data = new InMemoryAssistantData([item({ amount: 5000 })]);
    const model = new ScriptedQuestionModel(queryPlan(query()), "Gastaron $9.999 este mes.");

    await assert.rejects(useCase(data, model).execute(input()), AIProviderUnavailableError);
    assert.equal((await usage.status(userId.toString())).used, 0);
  });

  test("rechaza un marcador que no corresponde a ninguna cifra", async () => {
    const data = new InMemoryAssistantData([item({ amount: 5000 })]);
    const model = new ScriptedQuestionModel(queryPlan(query()), "Total {{f7}}.");

    await assert.rejects(useCase(data, model).execute(input()), AIProviderUnavailableError);
  });

  test("por categoría añade el total del período y explica de qué es cada porcentaje", async () => {
    const data = new InMemoryAssistantData([
      item({ amount: 6000 }),
      item({ amount: 4000, categoryId: TRANSPORT_ID }),
    ]);
    const model = new ScriptedQuestionModel(
      queryPlan(query({ kind: "BY_CATEGORY" })),
      "Gastaron {{f3}} en total.",
    );

    const result = await useCase(data, model).execute(input("¿En qué categoría gastamos más?"));

    assert.equal(result.answer, "Gastaron $10.000 en total.");
    assert.equal(result.facts.length, 3);
    assert.match(result.facts[2]?.label ?? "", /^Gastos totales, /);
    assert.equal(result.facts[2]?.percentage, null);
    const sent = model.composeRequests[0]?.facts ?? [];
    assert.equal(sent[0]?.percentageMeaning, "del total de gastos del período");
    assert.equal(sent[2]?.percentageMeaning, null);
    assert.equal(sent[0]?.name, "Supermercado");
    assert.equal(sent[1]?.name, "Transporte");
    assert.equal(sent[2]?.name, null);
  });

  test("los presupuestos explican que el porcentaje es lo usado del límite", async () => {
    const data = new InMemoryAssistantData(
      [item({ amount: 50_000, day: "2026-12-04" })],
      [{ categoryId: FOOD_ID, limit: 100_000, currency: "CLP" }],
    );
    const model = new ScriptedQuestionModel(queryPlan(query({ kind: "BUDGETS" })), "{{f1}}");

    await useCase(data, model).execute(input("¿Cómo van los presupuestos?"));

    assert.equal(model.composeRequests[0]?.facts[0]?.percentageMeaning, "usado del límite");
  });

  test("si la redacción cita una cifra junto a otro nombre, la pide otra vez", async () => {
    const data = new InMemoryAssistantData([
      item({ amount: 6000 }),
      item({ amount: 4000, categoryId: TRANSPORT_ID }),
    ]);
    const model = new ScriptedQuestionModel(queryPlan(query({ kind: "BY_CATEGORY" })), [
      "En Transporte van {{f1}}.",
      "En Transporte van {{f2}}.",
    ]);

    const result = await useCase(data, model).execute(input());

    assert.equal(result.answer, "En Transporte van $4.000.");
    assert.equal(model.composeRequests.length, 2);
    assert.equal((await usage.status(userId.toString())).used, 1);
  });

  test("si la segunda redacción también se rechaza, falla sin gastar cuota", async () => {
    const data = new InMemoryAssistantData([item({ amount: 5000 })]);
    const model = new ScriptedQuestionModel(queryPlan(query()), [
      "Gastaron $9.999.",
      "En diciembre de dos mil veintiocho gastaron {{f1}}.",
    ]);

    await assert.rejects(useCase(data, model).execute(input()), AIProviderUnavailableError);
    assert.equal(model.composeRequests.length, 2);
    assert.equal((await usage.status(userId.toString())).used, 0);
  });

  test("un fallo del proveedor al redactar no se reintenta", async () => {
    const data = new InMemoryAssistantData([item({ amount: 5000 })]);
    const model = new ScriptedQuestionModel(queryPlan(query()), new AIProviderUnavailableError());

    await assert.rejects(useCase(data, model).execute(input()), AIProviderUnavailableError);
    assert.equal(model.composeRequests.length, 1);
  });

  test("con la cuota agotada no llama al proveedor", async () => {
    const model = new ScriptedQuestionModel(queryPlan(query()));
    for (let count = 0; count < 3; count++) await usage.consume(userId.toString());

    await assert.rejects(
      useCase(new InMemoryAssistantData(), model).execute(input()),
      AiUsageLimitExceededError,
    );
    assert.equal(model.planRequests.length, 0);
  });

  test("si el proveedor falla no gasta cuota", async () => {
    const model = new ScriptedQuestionModel(new AIProviderUnavailableError());

    await assert.rejects(
      useCase(new InMemoryAssistantData(), model).execute(input()),
      AIProviderUnavailableError,
    );
    assert.equal((await usage.status(userId.toString())).used, 0);
  });

  test("nunca suma monedas distintas: devuelve un hecho por moneda", async () => {
    const data = new InMemoryAssistantData([
      item({ amount: 10_000, currency: "CLP" }),
      item({ amount: 2500, currency: "USD" }),
    ]);
    const model = new ScriptedQuestionModel(queryPlan(query()), "{{f1}} y {{f2}}");

    const result = await useCase(data, model).execute(input());

    assert.deepEqual(
      result.facts.map((fact) => fact.amount),
      [
        { amount: 10_000, currency: "CLP" },
        { amount: 2500, currency: "USD" },
      ],
    );
    assert.equal(result.answer, "$10.000 y US$25,00");
  });

  test("el mes es el del día del movimiento: lo del 30 de noviembre no entra a diciembre", async () => {
    const data = new InMemoryAssistantData([
      item({ amount: 1000, day: "2026-11-30" }),
      item({ amount: 2000, day: "2026-12-01" }),
    ]);
    const model = new ScriptedQuestionModel(queryPlan(query()));

    const result = await useCase(data, model).execute(input());

    assert.equal(result.facts[0]?.amount.amount, 2000);
  });

  test("compara dos períodos con la variación porcentual calculada por el backend", async () => {
    const data = new InMemoryAssistantData([
      item({ amount: 150_000, day: "2026-12-03" }),
      item({ amount: 100_000, day: "2026-11-10" }),
    ]);
    const model = new ScriptedQuestionModel(
      queryPlan(query({ kind: "COMPARE", compareFrom: "2026-11-01", compareTo: "2026-11-30" })),
      "Variación {{f3}} ({{f3%}}).",
    );

    const result = await useCase(data, model).execute(input());

    assert.equal(result.facts.length, 3);
    assert.equal(result.answer, "Variación $50.000 (+50 %).");
  });

  test("el estado de presupuestos usa lo gastado de la categoría en el mes y el límite", async () => {
    const data = new InMemoryAssistantData(
      [
        item({ amount: 60_000, day: "2026-12-04" }),
        item({ amount: 50_000, day: "2026-12-09" }),
        item({ amount: 70_000, day: "2026-11-09" }),
      ],
      [{ categoryId: FOOD_ID, limit: 100_000, currency: "CLP" }],
    );
    const model = new ScriptedQuestionModel(
      queryPlan(query({ kind: "BUDGETS" })),
      "Gastaron {{f1}} de {{f1:limit}} ({{f1%}}).",
    );

    const result = await useCase(data, model).execute(input("¿Cómo van los presupuestos?"));

    assert.equal(result.answer, "Gastaron $110.000 de $100.000 (110 %).");
    assert.deepEqual(result.facts[0]?.limit, { amount: 100_000, currency: "CLP" });
  });

  test("los mayores movimientos envían el título al modelo y no lo devuelven en los facts", async () => {
    const data = new InMemoryAssistantData([
      item({ amount: 90_000, title: "Refrigerador", day: "2026-12-03" }),
      item({ amount: 1000, title: "Pan" }),
    ]);
    const model = new ScriptedQuestionModel(
      queryPlan(query({ kind: "TOP_ITEMS", limit: 1 })),
      "{{f1}}",
    );

    const result = await useCase(data, model).execute(input("¿Cuál fue el mayor gasto?"));

    assert.equal(model.composeRequests[0]?.facts[0]?.itemTitle, "Refrigerador");
    assert.equal(JSON.stringify(result.facts).includes("Refrigerador"), false);
    assert.equal(result.facts.length, 1);
  });

  test("la tendencia entrega un hecho por mes", async () => {
    const data = new InMemoryAssistantData([
      item({ amount: 1000, day: "2026-10-05" }),
      item({ amount: 3000, day: "2026-12-05" }),
    ]);
    const model = new ScriptedQuestionModel(
      queryPlan(query({ kind: "TREND", from: "2026-10-01" })),
      "{{f1}} {{f2}} {{f3}}",
    );

    const result = await useCase(data, model).execute(input());

    assert.deepEqual(
      result.facts.map((fact) => fact.amount.amount),
      [1000, 0, 3000],
    );
  });

  test("un período de más de 24 meses atrás se explica sin error", async () => {
    const model = new ScriptedQuestionModel(queryPlan(query({ from: "2020-01-01" })));

    const result = await useCase(new InMemoryAssistantData(), model).execute(input());

    assert.match(result.answer, /hasta 24 meses/);
    assert.deepEqual(result.facts, []);
  });

  test("al modelo solo viajan nombres: ni ids de usuario ni de categorías", async () => {
    const model = new ScriptedQuestionModel(queryPlan(query()));

    await useCase(new InMemoryAssistantData([item({})]), model).execute(input());

    const sent = JSON.stringify(model.planRequests[0]);
    assert.equal(sent.includes(ANA_ID), false);
    assert.equal(sent.includes(FOOD_ID), false);
    assert.equal(sent.includes("Ana"), true);
    assert.equal(sent.includes("Supermercado"), true);
  });

  test("con el modelo determinista responde una pregunta simple con cifras reales", async () => {
    const data = new InMemoryAssistantData([item({ amount: 12_000, day: "2026-12-03" })]);
    const fake = new AskFinancialQuestionUseCase(data, new FakeFinancialQuestionModel(), usage);

    const result = await fake.execute(input("¿Cuánto gastamos este mes?"));

    assert.match(result.answer, /\$12\.000/);
    assert.equal(result.facts[0]?.amount.amount, 12_000);

    const unknown = await fake.execute(input("¿Qué hora es?"));
    assert.deepEqual(unknown.facts, []);
  });
});
