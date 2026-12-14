// tests/unit/contexts/ai-assistance/infrastructure/assistant-data.adapter.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { AskFinancialQuestionUseCase } from "../../../../../src/contexts/ai-assistance/application/commands/ask-financial-question.usecase.js";
import { AssistantQuestion } from "../../../../../src/contexts/ai-assistance/domain/value-objects/assistant-question.js";
import { FinancialDataAssistantAdapter } from "../../../../../src/contexts/ai-assistance/infrastructure/adapters/assistant-data.adapter.js";
import { GetBudgetsQuery } from "../../../../../src/contexts/budgeting/application/queries/get-budgets.query.js";
import { Budget } from "../../../../../src/contexts/budgeting/domain/entities/budget.js";
import { InMemoryBudgetRepository } from "../../../../../src/contexts/budgeting/infrastructure/persistence/in-memory-budget.repository.js";
import { GetFamilyDefaultCurrencyQuery } from "../../../../../src/contexts/family-access/application/queries/get-family-default-currency.query.js";
import { GetFamilyMembersQuery } from "../../../../../src/contexts/family-access/application/queries/get-family-members.query.js";
import { Family } from "../../../../../src/contexts/family-access/domain/entities/family.js";
import { FamilyName } from "../../../../../src/contexts/family-access/domain/value-objects/family-name.js";
import { UserId } from "../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { InMemoryFamilyRepository } from "../../../../../src/contexts/family-access/infrastructure/persistence/in-memory-family.repository.js";
import { GetCategoriesQuery } from "../../../../../src/contexts/financial-tracking/application/queries/get-categories.query.js";
import { GetFinancialItemsQuery } from "../../../../../src/contexts/financial-tracking/application/queries/get-financial-items.query.js";
import { GetPaymentMethodsQuery } from "../../../../../src/contexts/financial-tracking/application/queries/get-payment-methods.query.js";
import { Category } from "../../../../../src/contexts/financial-tracking/domain/entities/category.js";
import { FinancialItem } from "../../../../../src/contexts/financial-tracking/domain/entities/financial-item.js";
import { PaymentMethod } from "../../../../../src/contexts/financial-tracking/domain/entities/payment-method.js";
import { CategoryName } from "../../../../../src/contexts/financial-tracking/domain/value-objects/category-name.js";
import { FinancialItemType } from "../../../../../src/contexts/financial-tracking/domain/value-objects/financial-item-type.js";
import { PaymentMethodName } from "../../../../../src/contexts/financial-tracking/domain/value-objects/payment-method-name.js";
import { InMemoryCategoryRepository } from "../../../../../src/contexts/financial-tracking/infrastructure/persistence/in-memory-category.repository.js";
import { InMemoryFinancialItemRepository } from "../../../../../src/contexts/financial-tracking/infrastructure/persistence/in-memory-financial-item.repository.js";
import { InMemoryPaymentMethodRepository } from "../../../../../src/contexts/financial-tracking/infrastructure/persistence/in-memory-payment-method.repository.js";
import { Currency } from "../../../../../src/shared-kernel/domain/currency.js";
import { Money } from "../../../../../src/shared-kernel/domain/money.js";
import { Period } from "../../../../../src/shared-kernel/domain/period.js";
import { ScriptedQuestionModel } from "../doubles/in-memory-assistant-data.js";

const owner = UserId.generate();

describe("FinancialDataAssistantAdapter", () => {
  let family: Family;
  let items: InMemoryFinancialItemRepository;
  let adapter: FinancialDataAssistantAdapter;
  let food: Category;
  let archived: Category;
  let cash: PaymentMethod;
  let budgets: InMemoryBudgetRepository;

  beforeEach(async () => {
    const familyRepository = new InMemoryFamilyRepository();
    const categories = new InMemoryCategoryRepository();
    const methods = new InMemoryPaymentMethodRepository();
    items = new InMemoryFinancialItemRepository();
    budgets = new InMemoryBudgetRepository();
    family = Family.create(FamilyName.of("Casa"), owner);
    await familyRepository.save(family);
    food = Category.create(family.id, FinancialItemType.Expense, CategoryName.of("Comida"));
    archived = Category.create(family.id, FinancialItemType.Expense, CategoryName.of("Antigua"));
    archived.deprecate();
    await categories.save(food);
    await categories.save(archived);
    cash = PaymentMethod.create(family.id, PaymentMethodName.of("Efectivo"));
    await methods.save(cash);

    adapter = new FinancialDataAssistantAdapter({
      getCategoriesQuery: new GetCategoriesQuery(categories),
      getPaymentMethodsQuery: new GetPaymentMethodsQuery(methods),
      getFamilyMembersQuery: new GetFamilyMembersQuery(familyRepository),
      getFamilyDefaultCurrencyQuery: new GetFamilyDefaultCurrencyQuery(familyRepository),
      getFinancialItemsQuery: new GetFinancialItemsQuery(items),
      getBudgetsQuery: new GetBudgetsQuery(budgets),
      timeZone: "America/Santiago",
    });
  });

  async function addItem(
    amount: number,
    occurredOn: string,
    categoryId = food.id.toString(),
    currency = "CLP",
  ) {
    await items.save(
      FinancialItem.reconstitute({
        id: crypto.randomUUID(),
        familyId: family.id.toString(),
        recordedBy: owner.toString(),
        paymentMethodId: cash.id.toString(),
        type: FinancialItemType.Expense,
        amount,
        currency,
        categoryId,
        tagId: null,
        title: "Compra",
        note: null,
        occurredOn: new Date(occurredOn),
        createdAt: new Date(occurredOn),
      }),
    );
  }

  test("el catálogo incluye las categorías archivadas y no expone correos", async () => {
    const catalog = await adapter.loadCatalog(family.id.toString());

    assert.equal(catalog.currency, "CLP");
    assert.deepEqual(
      catalog.categories.map((category) => [category.name, category.archived]),
      [
        ["Comida", false],
        ["Antigua", true],
      ],
    );
    assert.equal(catalog.members[0]?.displayName, "Miembro 1");
    assert.equal(JSON.stringify(catalog).includes("@"), false);
  });

  test("el día del movimiento es el del calendario local, no el de UTC", async () => {
    // 02:00 UTC del 1 de diciembre son las 23:00 del 30 de noviembre en Santiago (UTC-3)
    await addItem(1000, "2026-12-01T02:00:00.000Z");
    await addItem(2000, "2026-12-01T12:00:00.000Z");

    const december = await adapter.loadItems(family.id.toString(), "2026-12-01", "2026-12-31");
    const november = await adapter.loadItems(family.id.toString(), "2026-11-01", "2026-11-30");

    assert.deepEqual(
      december.map((item) => item.amount),
      [2000],
    );
    assert.deepEqual(
      november.map((item) => item.amount),
      [1000],
    );
  });

  test("las cifras del Asistente coinciden con la suma de los movimientos, con dos monedas y una categoría archivada", async () => {
    await addItem(10_000, "2026-12-03T15:00:00.000Z");
    await addItem(4000, "2026-12-04T15:00:00.000Z", archived.id.toString());
    await addItem(2500, "2026-12-05T15:00:00.000Z", food.id.toString(), "USD");
    await addItem(9999, "2026-11-30T15:00:00.000Z");
    const useCase = new AskFinancialQuestionUseCase(
      adapter,
      new ScriptedQuestionModel(
        {
          outcome: "QUERY",
          queries: [
            {
              kind: "BY_CATEGORY",
              type: "EXPENSE",
              from: "2026-12-01",
              to: "2026-12-12",
              compareFrom: null,
              compareTo: null,
              categoryName: null,
              tagName: null,
              paymentMethodName: null,
              memberName: null,
              limit: null,
            },
          ],
        },
        "{{f1}} {{f2}} {{f3}}",
      ),
    );

    const result = await useCase.execute({
      familyId: family.id,
      requestedBy: owner,
      question: AssistantQuestion.create({ question: "¿En qué gastamos?", today: "2026-12-12" }),
    });

    assert.deepEqual(
      result.facts.map((fact) => [fact.label.split(",")[0], fact.amount]),
      [
        ["Gastos en Comida", { amount: 10_000, currency: "CLP" }],
        ["Gastos en Antigua", { amount: 4000, currency: "CLP" }],
        ["Gastos totales", { amount: 14_000, currency: "CLP" }],
        ["Gastos en Comida", { amount: 2500, currency: "USD" }],
        ["Gastos totales", { amount: 2500, currency: "USD" }],
      ],
    );
  });

  test("los presupuestos del mes salen del contexto de presupuestos", async () => {
    await budgets.insert(
      Budget.create(family.id, food.id, Period.of(2026, 12), Money.of(50_000, Currency.of("CLP"))),
    );

    const result = await adapter.loadBudgets(family.id.toString(), "2026-12");

    assert.deepEqual(result, [{ categoryId: food.id.toString(), limit: 50_000, currency: "CLP" }]);
  });
});
