// tests/unit/contexts/ai-assistance/infrastructure/ai-assistance.module.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { buildAiAssistanceModule } from "../../../../../src/contexts/ai-assistance/ai-assistance.module.js";
import { InMemorySuggestionRepository } from "../../../../../src/contexts/ai-assistance/infrastructure/persistence/in-memory-suggestion.repository.js";
import { GetFamilyDefaultCurrencyQuery } from "../../../../../src/contexts/family-access/application/queries/get-family-default-currency.query.js";
import type { GetFamilyMembershipQuery } from "../../../../../src/contexts/family-access/application/queries/get-family-membership.query.js";
import { Family } from "../../../../../src/contexts/family-access/domain/entities/family.js";
import { FamilyName } from "../../../../../src/contexts/family-access/domain/value-objects/family-name.js";
import { UserId } from "../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { InMemoryFamilyRepository } from "../../../../../src/contexts/family-access/infrastructure/persistence/in-memory-family.repository.js";
import type { CreateFinancialItemUseCase } from "../../../../../src/contexts/financial-tracking/application/commands/create-financial-item.usecase.js";
import { GetCategoriesQuery } from "../../../../../src/contexts/financial-tracking/application/queries/get-categories.query.js";
import type { GetFinancialItemQuery } from "../../../../../src/contexts/financial-tracking/application/queries/get-financial-item.query.js";
import { Category } from "../../../../../src/contexts/financial-tracking/domain/entities/category.js";
import { CategoryName } from "../../../../../src/contexts/financial-tracking/domain/value-objects/category-name.js";
import { FinancialItemType } from "../../../../../src/contexts/financial-tracking/domain/value-objects/financial-item-type.js";
import { TagName } from "../../../../../src/contexts/financial-tracking/domain/value-objects/tag-name.js";
import { InMemoryCategoryRepository } from "../../../../../src/contexts/financial-tracking/infrastructure/persistence/in-memory-category.repository.js";
import { Currency } from "../../../../../src/shared-kernel/domain/currency.js";
import { FakeEventBus } from "../../../shared/doubles/fake-event-bus.js";
import { InMemoryMerchantCategoryHistoryRepository } from "../doubles/in-memory-merchant-category-history.repository.js";
import { ScriptedLlmClient } from "../doubles/scripted-llm-client.js";

const owner = UserId.generate();

describe("buildAiAssistanceModule", () => {
  let family: Family;
  let familyRepository: InMemoryFamilyRepository;
  let categoryRepository: InMemoryCategoryRepository;
  let supermercado: Category;
  let archivada: Category;

  beforeEach(async () => {
    familyRepository = new InMemoryFamilyRepository();
    categoryRepository = new InMemoryCategoryRepository();
    family = Family.create(FamilyName.of("Casa"), owner);
    family.changeDefaultCurrency(Currency.of("USD"), owner);
    await familyRepository.save(family);
    supermercado = Category.create(
      family.id,
      FinancialItemType.Expense,
      CategoryName.of("Supermercado"),
    );
    supermercado.addTag(TagName.of("Frutas"));
    supermercado.addTag(TagName.of("Lácteos"));
    const lacteos = supermercado.tags.find((tag) => tag.name.toString() === "Lácteos");
    if (lacteos) supermercado.deprecateTag(lacteos.id);
    archivada = Category.create(family.id, FinancialItemType.Expense, CategoryName.of("Antigua"));
    archivada.deprecate();
    await categoryRepository.save(supermercado);
    await categoryRepository.save(archivada);
  });

  function buildModule(llmClient?: ScriptedLlmClient, receiptLlmClient?: ScriptedLlmClient) {
    return buildAiAssistanceModule({
      suggestionRepository: new InMemorySuggestionRepository(),
      merchantCategoryHistoryRepository: new InMemoryMerchantCategoryHistoryRepository(),
      eventBus: new FakeEventBus(),
      getCategoriesQuery: new GetCategoriesQuery(categoryRepository),
      getFamilyDefaultCurrencyQuery: new GetFamilyDefaultCurrencyQuery(familyRepository),
      getFamilyMembershipQuery: {} as GetFamilyMembershipQuery,
      createFinancialItemUseCase: {} as CreateFinancialItemUseCase,
      getFinancialItemQuery: {} as GetFinancialItemQuery,
      llmClient,
      receiptLlmClient,
    });
  }

  test("con un cliente LLM interpreta el texto con el modelo y el catálogo de la familia", async () => {
    const llm = new ScriptedLlmClient().replyWithJson({
      type: "EXPENSE",
      amount: "12.5",
      date: null,
      categoryName: "Supermercado",
      tagName: "Frutas",
      title: "Café",
    });
    const module = buildModule(llm);

    const suggestion = await module.useCases.parseNaturalLanguageExpense.execute({
      familyId: family.id,
      requestedBy: owner,
      rawText: "12 dólares y medio en café",
    });

    const system = llm.requests[0]?.system ?? "";
    assert.match(system, /USD/);
    assert.match(system, /Supermercado/);
    assert.doesNotMatch(system, /Antigua/);
    assert.match(system, /Frutas/);
    assert.doesNotMatch(system, /Lácteos/);
    assert.equal(suggestion.suggestedAmount.minorUnits, 1250);
    assert.equal(suggestion.suggestedAmount.currency.toString(), "USD");
    assert.equal(suggestion.suggestedCategoryId, supermercado.id.toString());
    assert.equal(suggestion.suggestedTagId, supermercado.tags[0]?.id.toString());
  });

  test("sin cliente LLM mantiene el parser determinista con la moneda de la familia", async () => {
    const module = buildModule();

    const suggestion = await module.useCases.parseNaturalLanguageExpense.execute({
      familyId: family.id,
      requestedBy: owner,
      rawText: "Gasté 12,50 en café",
    });

    assert.equal(suggestion.suggestedAmount.minorUnits, 1250);
    assert.equal(suggestion.suggestedAmount.currency.toString(), "USD");
  });

  test("lee el recibo con su propio cliente, sin usar el de texto", async () => {
    const textLlm = new ScriptedLlmClient();
    const receiptLlm = new ScriptedLlmClient().replyWithJson({
      merchantName: "Jumbo",
      total: "12.5",
      date: null,
      categoryName: "Supermercado",
      tagName: "Frutas",
    });
    const module = buildModule(textLlm, receiptLlm);

    const suggestion = await module.useCases.scanReceipt.execute({
      familyId: family.id,
      requestedBy: owner,
      image: {
        reference: "receipt.jpg",
        contentType: "image/jpeg",
        content: new Uint8Array([0xff, 0xd8, 0xff]),
      },
    });

    assert.equal(textLlm.requests.length, 0);
    assert.doesNotMatch(receiptLlm.requests[0]?.system ?? "", /Antigua|Lácteos/);
    assert.equal(suggestion.suggestedAmount.minorUnits, 1250);
    assert.equal(suggestion.suggestedAmount.currency.toString(), "USD");
    assert.equal(suggestion.suggestedCategoryId, supermercado.id.toString());
  });
});
