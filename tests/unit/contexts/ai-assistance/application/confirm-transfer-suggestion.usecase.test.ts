// tests/unit/contexts/ai-assistance/application/confirm-transfer-suggestion.usecase.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import {
  type ConfirmSuggestionInput,
  ConfirmSuggestionUseCase,
} from "../../../../../src/contexts/ai-assistance/application/commands/confirm-suggestion.usecase.js";
import { ExpenseSuggestion } from "../../../../../src/contexts/ai-assistance/domain/entities/expense-suggestion.js";
import { ReceiptSuggestion } from "../../../../../src/contexts/ai-assistance/domain/entities/receipt-suggestion.js";
import { SuggestionNotFoundError } from "../../../../../src/contexts/ai-assistance/domain/errors/suggestion-not-found.error.js";
import { TransferFromReceiptError } from "../../../../../src/contexts/ai-assistance/domain/errors/transfer-from-receipt.error.js";
import { ConfidenceScore } from "../../../../../src/contexts/ai-assistance/domain/value-objects/confidence-score.js";
import { MerchantName } from "../../../../../src/contexts/ai-assistance/domain/value-objects/merchant-name.js";
import { ReceiptImageRef } from "../../../../../src/contexts/ai-assistance/domain/value-objects/receipt-image-ref.js";
import { SuggestionStatus } from "../../../../../src/contexts/ai-assistance/domain/value-objects/suggestion-status.js";
import { SuggestionType } from "../../../../../src/contexts/ai-assistance/domain/value-objects/suggestion-type.js";
import { GetFamilyDefaultCurrencyQuery } from "../../../../../src/contexts/family-access/application/queries/get-family-default-currency.query.js";
import { GetFamilySummariesQuery } from "../../../../../src/contexts/family-access/application/queries/get-family-summaries.query.js";
import { UserId } from "../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { CreateFinancialItemUseCase } from "../../../../../src/contexts/financial-tracking/application/commands/create-financial-item.usecase.js";
import { GetFinancialItemQuery } from "../../../../../src/contexts/financial-tracking/application/queries/get-financial-item.query.js";
import { GetTransferQuery } from "../../../../../src/contexts/financial-tracking/application/queries/get-transfer.query.js";
import { TransactionDate } from "../../../../../src/contexts/financial-tracking/domain/value-objects/transaction-date.js";
import { TransferDirection } from "../../../../../src/contexts/financial-tracking/domain/value-objects/transfer-direction.js";
import { Currency } from "../../../../../src/shared-kernel/domain/currency.js";
import { Money } from "../../../../../src/shared-kernel/domain/money.js";
import { InMemoryUserPaymentMethodPreferenceRepository } from "../../financial-tracking/doubles/in-memory-user-payment-method-preference.repository.js";
import {
  buildTransferScenario,
  type TransferScenario,
} from "../../financial-tracking/helpers/transfer-scenario.js";
import { InMemoryMerchantCategoryHistoryRepository } from "../doubles/in-memory-merchant-category-history.repository.js";
import { InMemorySuggestionRepository } from "../doubles/in-memory-suggestion.repository.js";

describe("ConfirmSuggestionUseCase con transferencias", () => {
  let scenario: TransferScenario;
  let repository: InMemorySuggestionRepository;
  let useCase: ConfirmSuggestionUseCase;
  let suggestion: ExpenseSuggestion;

  beforeEach(async () => {
    scenario = await buildTransferScenario();
    repository = new InMemorySuggestionRepository();
    const { familyRepository, itemRepository, transferRepository } = scenario;
    useCase = new ConfirmSuggestionUseCase(
      repository,
      new CreateFinancialItemUseCase(
        itemRepository,
        scenario.categoryRepository,
        scenario.eventBus,
        scenario.paymentMethodRepository,
        new InMemoryUserPaymentMethodPreferenceRepository(),
        new GetFamilyDefaultCurrencyQuery(familyRepository),
      ),
      new GetFinancialItemQuery(itemRepository),
      new InMemoryMerchantCategoryHistoryRepository(),
      scenario.eventBus,
      scenario.createTransfer,
      new GetTransferQuery(
        transferRepository,
        itemRepository,
        new GetFamilySummariesQuery(familyRepository),
      ),
    );
    suggestion = await saveSuggestion(scenario.personal.id.toString());
  });

  async function saveSuggestion(counterpartFamilyId: string | null) {
    const created = ExpenseSuggestion.create({
      familyId: scenario.home.id.toString(),
      requestedBy: scenario.userId.toString(),
      rawInput: "pasé 50 mil a Personal",
      suggestedType: SuggestionType.Expense,
      suggestedAmount: Money.of(50000, Currency.default()),
      suggestedCategoryId: scenario.home.expense.id.toString(),
      suggestedTagId: null,
      suggestedDate: TransactionDate.of(new Date("2026-08-01T12:00:00.000Z")),
      suggestedTitle: "Arriendo",
      confidence: ConfidenceScore.create(0.9),
      transfer: counterpartFamilyId ? { counterpartFamilyId, issue: null } : null,
    });
    await repository.save(created);
    return created;
  }

  function transferInput(overrides: Partial<ConfirmSuggestionInput> = {}): ConfirmSuggestionInput {
    const { home, personal, userId } = scenario;
    return {
      familyId: home.id,
      requestedBy: userId,
      suggestionId: suggestion.id,
      edits: {},
      paymentMethodId: home.paymentMethod.id,
      transfer: {
        direction: TransferDirection.Out,
        counterpartFamilyId: personal.id,
        counterpart: {
          categoryId: personal.income.id,
          tagId: null,
          paymentMethodId: personal.paymentMethod.id,
        },
      },
      ...overrides,
    };
  }

  const itemsOf = async (side: "home" | "personal") =>
    scenario.itemRepository.findByFamilyId(scenario[side].id);

  test("crea las dos partes con el id de la sugerencia y lo revisado", async () => {
    const { item, transfer } = await useCase.execute(
      transferInput({ edits: { amount: 45000, title: "Arriendo de agosto" } }),
    );

    assert.equal(transfer?.transfer.id.toString(), suggestion.id.toString());
    assert.equal(item, transfer?.own);
    assert.equal(transfer?.own.amount.amount, 45000);
    assert.equal(transfer?.counterpart.title.toString(), "Arriendo de agosto");
    assert.ok(transfer?.counterpart.familyId.equals(scenario.personal.id));
    assert.equal(suggestion.status, SuggestionStatus.Confirmed);
    assert.equal(suggestion.confirmedItemId, item.id.toString());
  });

  test("dos confirmaciones, seguidas o a la vez, dejan una sola transferencia", async () => {
    const results = await Promise.all([
      useCase.execute(transferInput()),
      useCase.execute(transferInput()).catch(() => null),
    ]);
    const retry = await useCase.execute(transferInput());

    assert.equal(retry.transfer?.transfer.id.toString(), suggestion.id.toString());
    assert.equal(retry.item.id.toString(), results[0].item.id.toString());
    assert.equal((await itemsOf("home")).length, 1);
    assert.equal((await itemsOf("personal")).length, 1);
  });

  test("si no se pudo guardar la sugerencia, reintentar no duplica", async () => {
    const save = repository.save.bind(repository);
    repository.save = async () => {
      throw new Error("sin base de datos");
    };
    await assert.rejects(() => useCase.execute(transferInput()), /sin base de datos/);
    repository.save = save;
    // al leerla de nuevo de la base sigue pendiente
    const pending = ExpenseSuggestion.reconstitute({
      id: suggestion.id.toString(),
      familyId: suggestion.familyId,
      requestedBy: suggestion.requestedBy,
      rawInput: suggestion.rawInput,
      suggestedType: suggestion.suggestedType,
      suggestedAmount: 50000,
      currency: "CLP",
      suggestedCategoryId: suggestion.suggestedCategoryId,
      suggestedTagId: null,
      suggestedDate: suggestion.suggestedDate.value,
      suggestedTitle: suggestion.suggestedTitle,
      confidence: 0.9,
      status: SuggestionStatus.Pending,
      expiresAt: suggestion.expiresAt,
      transfer: suggestion.transfer,
    });
    await repository.save(pending);

    await useCase.execute(transferInput());

    assert.equal((await itemsOf("home")).length, 1);
    assert.equal((await itemsOf("personal")).length, 1);
    assert.equal(pending.status, SuggestionStatus.Confirmed);
  });

  test("el tipo se puede cambiar en la revisión, en los dos sentidos", async () => {
    const { transfer: _transfer, ...normal } = transferInput();
    const asItem = await useCase.execute(normal);
    assert.equal(asItem.transfer, null);
    assert.equal(asItem.item.transferId, null);
    assert.equal((await itemsOf("personal")).length, 0);

    suggestion = await saveSuggestion(null);
    const asTransfer = await useCase.execute(transferInput());
    assert.ok(asTransfer.transfer);
  });

  test("si algo de una parte no sirve no registra nada y sigue pendiente al releerla", async () => {
    const input = transferInput();
    assert.ok(input.transfer);
    input.transfer.counterpart.categoryId = scenario.home.income.id;
    let saved = 0;
    repository.save = async () => {
      saved += 1;
    };

    await assert.rejects(() => useCase.execute(input), {
      code: "FINANCIAL_TRACKING.CATEGORY_NOT_FOUND",
    });
    assert.equal(saved, 0);
    assert.equal((await itemsOf("home")).length, 0);
  });

  test("rechaza la sugerencia ajena y la transferencia desde un recibo", async () => {
    await assert.rejects(
      () => useCase.execute(transferInput({ requestedBy: UserId.generate() })),
      SuggestionNotFoundError,
    );

    const receipt = ReceiptSuggestion.fromScan({
      familyId: scenario.home.id.toString(),
      requestedBy: scenario.userId.toString(),
      receiptImageRef: ReceiptImageRef.create("recibo.jpg"),
      merchantName: MerchantName.create("Jumbo"),
      suggestedAmount: Money.of(50000, Currency.default()),
      suggestedCategoryId: scenario.home.expense.id.toString(),
      suggestedTagId: null,
      suggestedDate: TransactionDate.of(new Date("2026-08-01T12:00:00.000Z")),
      confidence: ConfidenceScore.create(0.9),
      suggestedTitle: "Jumbo",
    });
    await repository.save(receipt);
    await assert.rejects(
      () => useCase.execute(transferInput({ suggestionId: receipt.id })),
      TransferFromReceiptError,
    );
    assert.equal(receipt.status, SuggestionStatus.Pending);
    assert.equal((await itemsOf("home")).length, 0);
  });
});
