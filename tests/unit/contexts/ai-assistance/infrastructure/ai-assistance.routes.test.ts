// tests/unit/contexts/ai-assistance/infrastructure/ai-assistance.routes.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import Fastify from "fastify";
import type { ConfirmedSuggestionCommand } from "../../../../../src/contexts/ai-assistance/application/commands/confirm-suggestion.usecase.js";
import { ConfirmSuggestionUseCase } from "../../../../../src/contexts/ai-assistance/application/commands/confirm-suggestion.usecase.js";
import { DiscardSuggestionUseCase } from "../../../../../src/contexts/ai-assistance/application/commands/discard-suggestion.usecase.js";
import { ParseNaturalLanguageExpenseUseCase } from "../../../../../src/contexts/ai-assistance/application/commands/parse-natural-language-expense.usecase.js";
import { ScanReceiptUseCase } from "../../../../../src/contexts/ai-assistance/application/commands/scan-receipt.usecase.js";
import { AIProviderUnavailableError } from "../../../../../src/contexts/ai-assistance/domain/errors/ai-provider-unavailable.error.js";
import type { ReceiptScannerPort } from "../../../../../src/contexts/ai-assistance/domain/ports/receipt-scanner.port.js";
import { registerAiAssistanceRoutes } from "../../../../../src/contexts/ai-assistance/infrastructure/http/ai-assistance.routes.js";
import { FakeNaturalLanguageParser } from "../../../../../src/contexts/ai-assistance/infrastructure/providers/fake-natural-language-parser.adapter.js";
import { FakeReceiptScanner } from "../../../../../src/contexts/ai-assistance/infrastructure/providers/fake-receipt-scanner.adapter.js";
import { FamilyId } from "../../../../../src/contexts/family-access/domain/value-objects/family-id.js";
import { UserId } from "../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { FinancialItem } from "../../../../../src/contexts/financial-tracking/domain/entities/financial-item.js";
import { CategoryAssignment } from "../../../../../src/contexts/financial-tracking/domain/value-objects/category-assignment.js";
import { FinancialItemType } from "../../../../../src/contexts/financial-tracking/domain/value-objects/financial-item-type.js";
import { PaymentMethodId } from "../../../../../src/contexts/financial-tracking/domain/value-objects/payment-method-id.js";
import { registerErrorHandler } from "../../../../../src/platform/http/error-handler.js";
import { FakeEventBus } from "../../../shared/doubles/fake-event-bus.js";
import { InMemoryMerchantCategoryHistoryRepository } from "../doubles/in-memory-merchant-category-history.repository.js";
import { InMemorySuggestionRepository } from "../doubles/in-memory-suggestion.repository.js";
import { StaticParsingCatalog } from "../doubles/static-parsing-catalog.js";

const familyId = FamilyId.generate();
const userId = UserId.generate();
const categoryId = "33333333-3333-4333-8333-333333333333";

async function createApp(options: { scanner?: ReceiptScannerPort } = {}) {
  const suggestionRepository = new InMemorySuggestionRepository();
  const historyRepository = new InMemoryMerchantCategoryHistoryRepository();
  const eventBus = new FakeEventBus();
  const catalog = new StaticParsingCatalog();
  const createdItems = new Map<string, FinancialItem>();
  const createFinancialItem = {
    execute: async (input: ConfirmedSuggestionCommand) => {
      const item = toFakeItem(input);
      createdItems.set(item.id.toString(), item);
      return item;
    },
  };
  const financialItemLookup = {
    execute: async (input: { itemId: { toString(): string } }) =>
      createdItems.get(input.itemId.toString()) ?? null,
  };
  const app = Fastify({ logger: false });
  registerErrorHandler(app);

  await registerAiAssistanceRoutes(app, {
    authenticate: async (request) => {
      request.userId = userId;
    },
    requireFamilyMembership: () => async () => undefined,
    parseNaturalLanguageExpenseUseCase: new ParseNaturalLanguageExpenseUseCase(
      new FakeNaturalLanguageParser(),
      suggestionRepository,
      eventBus,
    ),
    scanReceiptUseCase: new ScanReceiptUseCase(
      options.scanner ?? new FakeReceiptScanner(),
      historyRepository,
      catalog,
      suggestionRepository,
      eventBus,
    ),
    confirmSuggestionUseCase: new ConfirmSuggestionUseCase(
      suggestionRepository,
      createFinancialItem,
      financialItemLookup,
      historyRepository,
      eventBus,
    ),
    discardSuggestionUseCase: new DiscardSuggestionUseCase(suggestionRepository, eventBus),
  });
  await app.ready();
  return { app, suggestionRepository, historyRepository, createdItems };
}

function toFakeItem(input: ConfirmedSuggestionCommand): FinancialItem {
  return FinancialItem.create(
    {
      familyId: input.familyId,
      recordedBy: input.recordedBy,
      paymentMethodId: input.paymentMethodId ?? PaymentMethodId.generate(),
      amount: input.amount,
      category: CategoryAssignment.of(input.categoryId, input.tagId),
      title: input.title,
      occurredOn: input.occurredOn,
      ...(input.note ? { note: input.note } : {}),
    },
    FinancialItemType.Expense,
  );
}

describe("AI Assistance HTTP routes", () => {
  test("crea una sugerencia desde texto y exige autenticación", async () => {
    const { app } = await createApp();

    const response = await app.inject({
      method: "POST",
      url: `/families/${familyId}/suggestions/text`,
      payload: { rawText: "Gasté $25.000 en bencina" },
    });
    assert.equal(response.statusCode, 201);
    assert.deepEqual(response.json().amount, { amount: 25000, currency: "CLP" });

    const unauthorizedApp = Fastify({ logger: false });
    registerErrorHandler(unauthorizedApp);
    await registerAiAssistanceRoutes(unauthorizedApp, {
      ...(await createAppDependencies()),
      authenticate: async (_request, reply) => reply.code(401).send({ error: "Missing token" }),
    });
    await unauthorizedApp.ready();
    const unauthorized = await unauthorizedApp.inject({
      method: "POST",
      url: `/families/${familyId}/suggestions/text`,
      payload: { rawText: "Gasté $25.000" },
    });
    assert.equal(unauthorized.statusCode, 401);
    await app.close();
    await unauthorizedApp.close();
  });

  test("acepta un recibo multipart", async () => {
    const { app } = await createApp();
    const boundary = "ai-assistance-boundary";
    const multipartPrefix = `${[
      `--${boundary}`,
      'Content-Disposition: form-data; name="file"; filename="jumbo-25000.jpg"',
      "Content-Type: image/jpeg",
      "",
    ].join("\r\n")}\r\n`;
    const payload = Buffer.concat([
      Buffer.from(multipartPrefix),
      Buffer.from([0xff, 0xd8, 0xff, 0x00]),
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const response = await app.inject({
      method: "POST",
      url: `/families/${familyId}/suggestions/receipt`,
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      payload,
    });
    assert.equal(response.statusCode, 201);
    assert.equal(response.json().source, "RECEIPT");
    await app.close();
  });

  test("confirma y descarta sugerencias mediante sus endpoints", async () => {
    const { app } = await createApp();
    const created = await app.inject({
      method: "POST",
      url: `/families/${familyId}/suggestions/text`,
      payload: { rawText: "Gasté $25.000" },
    });
    const suggestionId = created.json().id;

    const confirmed = await app.inject({
      method: "POST",
      url: `/families/${familyId}/suggestions/${suggestionId}/confirm`,
      payload: { categoryId, title: "Bencina" },
    });
    assert.equal(confirmed.statusCode, 201);

    const discarded = await app.inject({
      method: "POST",
      url: `/families/${familyId}/suggestions/text`,
      payload: { rawText: "Gasté $1.000" },
    });
    const discardedResponse = await app.inject({
      method: "DELETE",
      url: `/families/${familyId}/suggestions/${discarded.json().id}`,
    });
    assert.equal(discardedResponse.statusCode, 204);
    await app.close();
  });

  test("la sugerencia de texto informa el tipo propuesto", async () => {
    const { app } = await createApp();

    const response = await app.inject({
      method: "POST",
      url: `/families/${familyId}/suggestions/text`,
      payload: { rawText: "Gasté $25.000 en bencina" },
    });

    assert.equal(response.statusCode, 201);
    assert.equal(response.json().type, "EXPENSE");
    await app.close();
  });

  test("confirma con medio de pago y observación", async () => {
    const { app } = await createApp();
    const created = await app.inject({
      method: "POST",
      url: `/families/${familyId}/suggestions/text`,
      payload: { rawText: "Gasté $25.000" },
    });
    const paymentMethodId = "55555555-5555-4555-8555-555555555555";

    const confirmed = await app.inject({
      method: "POST",
      url: `/families/${familyId}/suggestions/${created.json().id}/confirm`,
      payload: { categoryId, title: "Bencina", paymentMethodId, note: "Viaje a la costa" },
    });

    assert.equal(confirmed.statusCode, 201);
    assert.equal(confirmed.json().paymentMethodId, paymentMethodId);
    assert.equal(confirmed.json().note, "Viaje a la costa");
    await app.close();
  });

  test("rechaza un medio de pago vacío o una observación que no es texto", async () => {
    const { app } = await createApp();
    const created = await app.inject({
      method: "POST",
      url: `/families/${familyId}/suggestions/text`,
      payload: { rawText: "Gasté $25.000" },
    });
    const url = `/families/${familyId}/suggestions/${created.json().id}/confirm`;

    for (const payload of [
      { categoryId, title: "Bencina", paymentMethodId: "" },
      { categoryId, title: "Bencina", note: { text: "x" } },
    ]) {
      const response = await app.inject({ method: "POST", url, payload });
      assert.equal(response.statusCode, 400);
      assert.equal(response.json().error, "HTTP.INVALID_REQUEST_BODY");
    }
    await app.close();
  });

  test("un monto editado sin moneda usa la moneda de la sugerencia", async () => {
    const { app } = await createApp();
    const created = await app.inject({
      method: "POST",
      url: `/families/${familyId}/suggestions/text`,
      payload: { rawText: "Gasté $25.000" },
    });

    const confirmed = await app.inject({
      method: "POST",
      url: `/families/${familyId}/suggestions/${created.json().id}/confirm`,
      payload: { categoryId, title: "Bencina", amount: 30000 },
    });

    assert.equal(confirmed.statusCode, 201);
    assert.deepEqual(confirmed.json().amount, { amount: 30000, currency: "CLP" });
    await app.close();
  });

  test("un reintento de confirmación responde el mismo movimiento", async () => {
    const { app, createdItems } = await createApp();
    const created = await app.inject({
      method: "POST",
      url: `/families/${familyId}/suggestions/text`,
      payload: { rawText: "Gasté $25.000" },
    });
    const request = {
      method: "POST" as const,
      url: `/families/${familyId}/suggestions/${created.json().id}/confirm`,
      payload: { categoryId, title: "Bencina" },
    };

    const first = await app.inject(request);
    const retry = await app.inject(request);

    assert.equal(retry.statusCode, 201);
    assert.equal(retry.json().id, first.json().id);
    assert.equal(createdItems.size, 1);
    await app.close();
  });

  test("rechaza una imagen no admitida con un código AI_ASSISTANCE", async () => {
    const { app } = await createApp();
    const boundary = "ai-assistance-boundary";
    const payload = Buffer.concat([
      Buffer.from(
        `${[
          `--${boundary}`,
          'Content-Disposition: form-data; name="file"; filename="recibo.gif"',
          "Content-Type: image/gif",
          "",
        ].join("\r\n")}\r\n`,
      ),
      Buffer.from("GIF89a"),
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const response = await app.inject({
      method: "POST",
      url: `/families/${familyId}/suggestions/receipt`,
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      payload,
    });

    assert.equal(response.statusCode, 400);
    assert.equal(response.json().error, "AI_ASSISTANCE.UNSUPPORTED_IMAGE_TYPE");
    await app.close();
  });

  test("responde 503 si el proveedor de IA no puede leer el recibo", async () => {
    const { app } = await createApp({
      scanner: {
        scan: async () => {
          throw new AIProviderUnavailableError("caído");
        },
      },
    });
    const boundary = "receipt-boundary";
    const payload = Buffer.concat([
      Buffer.from(
        `${[
          `--${boundary}`,
          'Content-Disposition: form-data; name="file"; filename="receipt.jpg"',
          "Content-Type: image/jpeg",
          "",
        ].join("\r\n")}\r\n`,
      ),
      Buffer.from([0xff, 0xd8, 0xff]),
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const response = await app.inject({
      method: "POST",
      url: `/families/${familyId}/suggestions/receipt`,
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      payload,
    });

    assert.equal(response.statusCode, 503);
    assert.equal(response.json().error, "AI_ASSISTANCE.PROVIDER_UNAVAILABLE");
    await app.close();
  });

  test("rechaza un body de texto inválido", async () => {
    const { app } = await createApp();

    const response = await app.inject({
      method: "POST",
      url: `/families/${familyId}/suggestions/text`,
      payload: {},
    });
    assert.equal(response.statusCode, 400);
    assert.equal(response.json().error, "HTTP.INVALID_REQUEST_BODY");
    await app.close();
  });
});

async function createAppDependencies() {
  const suggestionRepository = new InMemorySuggestionRepository();
  const historyRepository = new InMemoryMerchantCategoryHistoryRepository();
  const eventBus = new FakeEventBus();
  return {
    requireFamilyMembership: () => async () => undefined,
    parseNaturalLanguageExpenseUseCase: new ParseNaturalLanguageExpenseUseCase(
      new FakeNaturalLanguageParser(),
      suggestionRepository,
      eventBus,
    ),
    scanReceiptUseCase: new ScanReceiptUseCase(
      new FakeReceiptScanner(),
      historyRepository,
      new StaticParsingCatalog(),
      suggestionRepository,
      eventBus,
    ),
    confirmSuggestionUseCase: new ConfirmSuggestionUseCase(
      suggestionRepository,
      { execute: async () => undefined },
      { execute: async () => null },
      historyRepository,
      eventBus,
    ),
    discardSuggestionUseCase: new DiscardSuggestionUseCase(suggestionRepository, eventBus),
  };
}
