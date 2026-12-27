// tests/unit/contexts/ai-assistance/application/confirm-suggestion.usecase.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { ConfirmedSuggestionCommand } from "../../../../../src/contexts/ai-assistance/application/commands/confirm-suggestion.usecase.js";
import { ConfirmSuggestionUseCase } from "../../../../../src/contexts/ai-assistance/application/commands/confirm-suggestion.usecase.js";
import { ExpenseSuggestion } from "../../../../../src/contexts/ai-assistance/domain/entities/expense-suggestion.js";
import { MerchantCategoryHistory } from "../../../../../src/contexts/ai-assistance/domain/entities/merchant-category-history.js";
import { ReceiptSuggestion } from "../../../../../src/contexts/ai-assistance/domain/entities/receipt-suggestion.js";
import { SuggestionNotFoundError } from "../../../../../src/contexts/ai-assistance/domain/errors/suggestion-not-found.error.js";
import { SuggestionNotPendingError } from "../../../../../src/contexts/ai-assistance/domain/errors/suggestion-not-pending.error.js";
import { MerchantCategoryLearned } from "../../../../../src/contexts/ai-assistance/domain/events/merchant-category-learned.event.js";
import { SuggestionConfirmed } from "../../../../../src/contexts/ai-assistance/domain/events/suggestion-confirmed.event.js";
import { ConfidenceScore } from "../../../../../src/contexts/ai-assistance/domain/value-objects/confidence-score.js";
import { MerchantName } from "../../../../../src/contexts/ai-assistance/domain/value-objects/merchant-name.js";
import { ReceiptImageRef } from "../../../../../src/contexts/ai-assistance/domain/value-objects/receipt-image-ref.js";
import { SuggestionId } from "../../../../../src/contexts/ai-assistance/domain/value-objects/suggestion-id.js";
import { SuggestionType } from "../../../../../src/contexts/ai-assistance/domain/value-objects/suggestion-type.js";
import { FamilyId } from "../../../../../src/contexts/family-access/domain/value-objects/family-id.js";
import { UserId } from "../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { FinancialItem } from "../../../../../src/contexts/financial-tracking/domain/entities/financial-item.js";
import { CategoryAssignment } from "../../../../../src/contexts/financial-tracking/domain/value-objects/category-assignment.js";
import type { FinancialItemId } from "../../../../../src/contexts/financial-tracking/domain/value-objects/financial-item-id.js";
import { FinancialItemType } from "../../../../../src/contexts/financial-tracking/domain/value-objects/financial-item-type.js";
import { Note } from "../../../../../src/contexts/financial-tracking/domain/value-objects/note.js";
import { PaymentMethodId } from "../../../../../src/contexts/financial-tracking/domain/value-objects/payment-method-id.js";
import { TransactionDate } from "../../../../../src/contexts/financial-tracking/domain/value-objects/transaction-date.js";
import { Currency } from "../../../../../src/shared-kernel/domain/currency.js";
import { Money } from "../../../../../src/shared-kernel/domain/money.js";
import { FakeEventBus } from "../../../shared/doubles/fake-event-bus.js";
import { InMemoryMerchantCategoryHistoryRepository } from "../doubles/in-memory-merchant-category-history.repository.js";
import { InMemorySuggestionRepository } from "../doubles/in-memory-suggestion.repository.js";

const categoryId = "33333333-3333-4333-8333-333333333333";
const tagId = "44444444-4444-4444-8444-444444444444";

class FakeCreateFinancialItemUseCase {
  readonly commands: ConfirmedSuggestionCommand[] = [];
  readonly items = new Map<string, FinancialItem>();

  async execute(command: ConfirmedSuggestionCommand): Promise<FinancialItem> {
    this.commands.push(command);
    const item = FinancialItem.create(
      {
        familyId: command.familyId,
        recordedBy: command.recordedBy,
        paymentMethodId: command.paymentMethodId ?? PaymentMethodId.generate(),
        amount: command.amount,
        category: CategoryAssignment.of(command.categoryId, command.tagId),
        title: command.title,
        occurredOn: command.occurredOn,
        ...(command.note ? { note: command.note } : {}),
      },
      FinancialItemType.Expense,
    );
    this.items.set(item.id.toString(), item);
    return item;
  }

  /** Lookup del movimiento creado, como lo haría GetFinancialItemQuery. */
  readonly lookup = {
    execute: async (input: { familyId: FamilyId; itemId: FinancialItemId }) => {
      const item = this.items.get(input.itemId.toString());
      return item?.familyId.equals(input.familyId) ? item : null;
    },
  };
}

const noTransfers = {
  execute: async (): Promise<never> => assert.fail("no debe usar transferencias"),
};

function buildUseCase(
  repository: InMemorySuggestionRepository,
  createFinancialItem = new FakeCreateFinancialItemUseCase(),
  eventBus = new FakeEventBus(),
  historyRepository = new InMemoryMerchantCategoryHistoryRepository(),
): ConfirmSuggestionUseCase {
  return new ConfirmSuggestionUseCase(
    repository,
    createFinancialItem,
    createFinancialItem.lookup,
    historyRepository,
    eventBus,
    noTransfers,
    noTransfers,
  );
}

function createExpenseSuggestion(familyId: FamilyId, requestedBy: UserId): ExpenseSuggestion {
  const suggestion = ExpenseSuggestion.create({
    familyId: familyId.toString(),
    requestedBy: requestedBy.toString(),
    rawInput: "Gasté $25.000 en bencina",
    suggestedType: SuggestionType.Expense,
    suggestedAmount: Money.of(25000, Currency.default()),
    suggestedCategoryId: categoryId,
    suggestedTagId: null,
    suggestedDate: TransactionDate.of(new Date("2026-09-01T12:00:00.000Z")),
    confidence: ConfidenceScore.create(0.5),
    suggestedTitle: "Bencina",
  });
  suggestion.pullDomainEvents();
  return suggestion;
}

function createReceiptSuggestion(familyId: FamilyId, requestedBy: UserId): ReceiptSuggestion {
  const suggestion = ReceiptSuggestion.fromScan({
    familyId: familyId.toString(),
    requestedBy: requestedBy.toString(),
    receiptImageRef: ReceiptImageRef.create("receipts/jumbo-25000.jpg"),
    merchantName: MerchantName.create("Jumbo"),
    suggestedAmount: Money.of(25000, Currency.default()),
    suggestedCategoryId: categoryId,
    suggestedTagId: null,
    suggestedDate: TransactionDate.of(new Date("2026-09-01T12:00:00.000Z")),
    confidence: ConfidenceScore.create(0.5),
    suggestedTitle: "Jumbo",
  });
  suggestion.pullDomainEvents();
  return suggestion;
}

describe("ConfirmSuggestionUseCase", () => {
  test("confirma una sugerencia de texto llamando al caso de uso financiero", async () => {
    const familyId = FamilyId.generate();
    const requestedBy = UserId.generate();
    const suggestion = createExpenseSuggestion(familyId, requestedBy);
    const repository = new InMemorySuggestionRepository();
    await repository.save(suggestion);
    const createFinancialItem = new FakeCreateFinancialItemUseCase();
    const eventBus = new FakeEventBus();
    const useCase = buildUseCase(repository, createFinancialItem, eventBus);

    await useCase.execute({
      familyId,
      requestedBy,
      suggestionId: suggestion.id,
      edits: { categoryId, tagId, title: "Bencina" },
    });

    assert.equal(createFinancialItem.commands.length, 1);
    assert.equal(createFinancialItem.commands[0]?.familyId.toString(), familyId.toString());
    assert.equal(createFinancialItem.commands[0]?.recordedBy.toString(), requestedBy.toString());
    assert.equal(createFinancialItem.commands[0]?.categoryId.toString(), categoryId);
    assert.equal(createFinancialItem.commands[0]?.tagId?.toString(), tagId);
    assert.equal(createFinancialItem.commands[0]?.title.toString(), "Bencina");
    assert(eventBus.publishedEvents[0] instanceof SuggestionConfirmed);
  });

  test("aprende la categoría de un recibo y publica MerchantCategoryLearned", async () => {
    const familyId = FamilyId.generate();
    const requestedBy = UserId.generate();
    const suggestion = createReceiptSuggestion(familyId, requestedBy);
    const repository = new InMemorySuggestionRepository();
    await repository.save(suggestion);
    const historyRepository = new InMemoryMerchantCategoryHistoryRepository();
    const eventBus = new FakeEventBus();
    const useCase = buildUseCase(
      repository,
      new FakeCreateFinancialItemUseCase(),
      eventBus,
      historyRepository,
    );

    await useCase.execute({
      familyId,
      requestedBy,
      suggestionId: suggestion.id,
      edits: { categoryId, title: "Jumbo" },
    });

    const history = await historyRepository.findByMerchant(
      familyId.toString(),
      MerchantName.create("Jumbo"),
    );
    assert.equal(history?.categoryId, categoryId);
    assert(eventBus.publishedEvents.some((event) => event instanceof MerchantCategoryLearned));
  });

  test("refuerza el historial existente de un recibo", async () => {
    const familyId = FamilyId.generate();
    const requestedBy = UserId.generate();
    const suggestion = createReceiptSuggestion(familyId, requestedBy);
    const repository = new InMemorySuggestionRepository();
    await repository.save(suggestion);
    const historyRepository = new InMemoryMerchantCategoryHistoryRepository();
    await historyRepository.save(
      MerchantCategoryHistory.create({
        familyId: familyId.toString(),
        merchantName: MerchantName.create("Jumbo"),
        categoryId,
        tagId: null,
      }),
    );
    const useCase = buildUseCase(
      repository,
      new FakeCreateFinancialItemUseCase(),
      new FakeEventBus(),
      historyRepository,
    );

    await useCase.execute({
      familyId,
      requestedBy,
      suggestionId: suggestion.id,
      edits: { categoryId, title: "Jumbo" },
    });

    const history = await historyRepository.findByMerchant(
      familyId.toString(),
      MerchantName.create("Jumbo"),
    );
    assert.equal(history?.timesUsed, 2);
  });

  test("rechaza una sugerencia inexistente o ya no pendiente", async () => {
    const repository = new InMemorySuggestionRepository();
    const useCase = buildUseCase(repository);
    const familyId = FamilyId.generate();
    const requestedBy = UserId.generate();

    await assert.rejects(
      () =>
        useCase.execute({
          familyId,
          requestedBy,
          suggestionId: SuggestionId.generate(),
          edits: { categoryId, title: "Bencina" },
        }),
      SuggestionNotFoundError,
    );

    const suggestion = createExpenseSuggestion(familyId, requestedBy);
    await repository.save(suggestion);
    suggestion.discard();
    await assert.rejects(
      () =>
        useCase.execute({
          familyId,
          requestedBy,
          suggestionId: suggestion.id,
          edits: { categoryId, title: "Bencina" },
        }),
      SuggestionNotPendingError,
    );
  });

  test("pasa el medio de pago y la observación al caso de uso financiero", async () => {
    const familyId = FamilyId.generate();
    const requestedBy = UserId.generate();
    const suggestion = createExpenseSuggestion(familyId, requestedBy);
    const repository = new InMemorySuggestionRepository();
    await repository.save(suggestion);
    const createFinancialItem = new FakeCreateFinancialItemUseCase();
    const paymentMethodId = PaymentMethodId.generate();

    const { item } = await buildUseCase(repository, createFinancialItem).execute({
      familyId,
      requestedBy,
      suggestionId: suggestion.id,
      edits: {},
      paymentMethodId,
      note: Note.of("Pagado con la tarjeta de la casa"),
    });

    const command = createFinancialItem.commands[0];
    assert.equal(command?.paymentMethodId?.toString(), paymentMethodId.toString());
    assert.equal(command?.note?.toString(), "Pagado con la tarjeta de la casa");
    assert.equal(item.paymentMethodId.toString(), paymentMethodId.toString());
  });

  test("sin medio de pago ni observación deja que el caso de uso financiero use sus valores", async () => {
    const familyId = FamilyId.generate();
    const requestedBy = UserId.generate();
    const suggestion = createExpenseSuggestion(familyId, requestedBy);
    const repository = new InMemorySuggestionRepository();
    await repository.save(suggestion);
    const createFinancialItem = new FakeCreateFinancialItemUseCase();

    await buildUseCase(repository, createFinancialItem).execute({
      familyId,
      requestedBy,
      suggestionId: suggestion.id,
      edits: {},
    });

    assert.equal(createFinancialItem.commands[0]?.paymentMethodId, undefined);
    assert.equal(createFinancialItem.commands[0]?.note, undefined);
  });

  test("un monto editado sin moneda usa la moneda de la sugerencia", async () => {
    const familyId = FamilyId.generate();
    const requestedBy = UserId.generate();
    const suggestion = ExpenseSuggestion.create({
      familyId: familyId.toString(),
      requestedBy: requestedBy.toString(),
      rawInput: "Pagué 15.99 dólares de streaming",
      suggestedType: SuggestionType.Expense,
      suggestedAmount: Money.ofMinor(1599, Currency.of("USD")),
      suggestedCategoryId: categoryId,
      suggestedTagId: null,
      suggestedDate: TransactionDate.of(new Date("2026-09-01T12:00:00.000Z")),
      confidence: ConfidenceScore.create(0.8),
      suggestedTitle: "Streaming",
    });
    const repository = new InMemorySuggestionRepository();
    await repository.save(suggestion);
    const createFinancialItem = new FakeCreateFinancialItemUseCase();

    await buildUseCase(repository, createFinancialItem).execute({
      familyId,
      requestedBy,
      suggestionId: suggestion.id,
      edits: { amount: 1899 },
    });

    assert.equal(createFinancialItem.commands[0]?.amount.minorUnits, 1899);
    assert.equal(createFinancialItem.commands[0]?.amount.currency.toString(), "USD");
  });

  test("un monto editado con moneda respeta la moneda indicada", async () => {
    const familyId = FamilyId.generate();
    const requestedBy = UserId.generate();
    const suggestion = createExpenseSuggestion(familyId, requestedBy);
    const repository = new InMemorySuggestionRepository();
    await repository.save(suggestion);
    const createFinancialItem = new FakeCreateFinancialItemUseCase();

    await buildUseCase(repository, createFinancialItem).execute({
      familyId,
      requestedBy,
      suggestionId: suggestion.id,
      edits: { amount: 1899, currency: Currency.of("USD") },
    });

    assert.equal(createFinancialItem.commands[0]?.amount.currency.toString(), "USD");
  });

  test("un reintento de confirmación devuelve el mismo movimiento sin crear otro", async () => {
    const familyId = FamilyId.generate();
    const requestedBy = UserId.generate();
    const suggestion = createExpenseSuggestion(familyId, requestedBy);
    const repository = new InMemorySuggestionRepository();
    await repository.save(suggestion);
    const createFinancialItem = new FakeCreateFinancialItemUseCase();
    const eventBus = new FakeEventBus();
    const useCase = buildUseCase(repository, createFinancialItem, eventBus);
    const input = { familyId, requestedBy, suggestionId: suggestion.id, edits: {} };

    const { item: first } = await useCase.execute(input);
    const publishedAfterFirst = eventBus.publishedEvents.length;
    const { item: retry } = await useCase.execute(input);

    assert.equal(retry.id.toString(), first.id.toString());
    assert.equal(createFinancialItem.commands.length, 1);
    assert.equal(eventBus.publishedEvents.length, publishedAfterFirst);
    assert.equal(suggestion.confirmedItemId, first.id.toString());
  });

  test("un reintento rechaza la sugerencia si su movimiento ya no existe", async () => {
    const familyId = FamilyId.generate();
    const requestedBy = UserId.generate();
    const suggestion = createExpenseSuggestion(familyId, requestedBy);
    const repository = new InMemorySuggestionRepository();
    await repository.save(suggestion);
    const createFinancialItem = new FakeCreateFinancialItemUseCase();
    const useCase = buildUseCase(repository, createFinancialItem);
    const input = { familyId, requestedBy, suggestionId: suggestion.id, edits: {} };

    await useCase.execute(input);
    createFinancialItem.items.clear();

    await assert.rejects(() => useCase.execute(input), SuggestionNotPendingError);
  });

  test("no confirma la sugerencia de otra persona, tampoco si ya se confirmó", async () => {
    const familyId = FamilyId.generate();
    const requestedBy = UserId.generate();
    const suggestion = createExpenseSuggestion(familyId, requestedBy);
    const repository = new InMemorySuggestionRepository();
    await repository.save(suggestion);
    const createFinancialItem = new FakeCreateFinancialItemUseCase();
    const useCase = buildUseCase(repository, createFinancialItem);
    const input = { familyId, requestedBy, suggestionId: suggestion.id, edits: {} };
    const stranger = { ...input, requestedBy: UserId.generate() };

    await assert.rejects(() => useCase.execute(stranger), SuggestionNotFoundError);
    await useCase.execute(input);
    await assert.rejects(() => useCase.execute(stranger), SuggestionNotFoundError);
    assert.equal(createFinancialItem.commands.length, 1);
  });
});
