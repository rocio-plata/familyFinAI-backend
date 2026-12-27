// tests/unit/contexts/financial-tracking/helpers/transfer-scenario.ts
import { GetFamilySummariesQuery } from "../../../../../src/contexts/family-access/application/queries/get-family-summaries.query.js";
import { Family } from "../../../../../src/contexts/family-access/domain/entities/family.js";
import { FamilyName } from "../../../../../src/contexts/family-access/domain/value-objects/family-name.js";
import { UserId } from "../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import type { CreateTransferInput } from "../../../../../src/contexts/financial-tracking/application/commands/create-transfer.usecase.js";
import { CreateTransferUseCase } from "../../../../../src/contexts/financial-tracking/application/commands/create-transfer.usecase.js";
import { Category } from "../../../../../src/contexts/financial-tracking/domain/entities/category.js";
import { PaymentMethod } from "../../../../../src/contexts/financial-tracking/domain/entities/payment-method.js";
import { CategoryName } from "../../../../../src/contexts/financial-tracking/domain/value-objects/category-name.js";
import { FinancialItemType } from "../../../../../src/contexts/financial-tracking/domain/value-objects/financial-item-type.js";
import { PaymentMethodName } from "../../../../../src/contexts/financial-tracking/domain/value-objects/payment-method-name.js";
import { TagName } from "../../../../../src/contexts/financial-tracking/domain/value-objects/tag-name.js";
import { Title } from "../../../../../src/contexts/financial-tracking/domain/value-objects/title.js";
import { TransactionDate } from "../../../../../src/contexts/financial-tracking/domain/value-objects/transaction-date.js";
import { TransferDirection } from "../../../../../src/contexts/financial-tracking/domain/value-objects/transfer-direction.js";
import { TransferId } from "../../../../../src/contexts/financial-tracking/domain/value-objects/transfer-id.js";
import { InMemoryTransferRepository } from "../../../../../src/contexts/financial-tracking/infrastructure/persistence/in-memory-transfer.repository.js";
import { DirectUnitOfWork } from "../../../../../src/platform/db/unit-of-work.js";
import { Currency } from "../../../../../src/shared-kernel/domain/currency.js";
import { Money } from "../../../../../src/shared-kernel/domain/money.js";
import { FakeEventBus } from "../../../shared/doubles/fake-event-bus.js";
import { InMemoryFamilyRepository } from "../../family-access/doubles/in-memory-family.repository.js";
import { InMemoryCategoryRepository } from "../doubles/in-memory-category.repository.js";
import { InMemoryFinancialItemRepository } from "../doubles/in-memory-financial-item.repository.js";
import { InMemoryPaymentMethodRepository } from "../doubles/in-memory-payment-method.repository.js";

/** Dos familias con una persona en común, y en cada una categorías de ambos tipos y un medio. */
async function buildTransferScenario() {
  const familyRepository = new InMemoryFamilyRepository();
  const categoryRepository = new InMemoryCategoryRepository();
  const paymentMethodRepository = new InMemoryPaymentMethodRepository();
  const itemRepository = new InMemoryFinancialItemRepository();
  const transferRepository = new InMemoryTransferRepository(itemRepository);
  const eventBus = new FakeEventBus();
  const userId = UserId.generate();

  async function addFamily(name: string, ownerId = userId) {
    const family = Family.create(FamilyName.of(name), ownerId);
    family.pullDomainEvents();
    await familyRepository.save(family);

    const expense = Category.create(
      family.id,
      FinancialItemType.Expense,
      CategoryName.of("Envíos"),
    );
    expense.addTag(TagName.of("Mensual"));
    const income = Category.create(family.id, FinancialItemType.Income, CategoryName.of("Aportes"));
    income.addTag(TagName.of("Mensual"));
    for (const category of [expense, income]) {
      category.pullDomainEvents();
      categoryRepository.add(category);
    }
    const paymentMethod = PaymentMethod.create(family.id, PaymentMethodName.of("Transferencia"));
    await paymentMethodRepository.save(paymentMethod);
    return { family, id: family.id, expense, income, paymentMethod };
  }

  const home = await addFamily("Casa");
  const personal = await addFamily("Personal");

  function outInput(overrides: Partial<CreateTransferInput> = {}): CreateTransferInput {
    return {
      id: TransferId.generate(),
      familyId: home.id,
      counterpartFamilyId: personal.id,
      direction: TransferDirection.Out,
      requestedBy: userId,
      amount: Money.of(50000, Currency.default()),
      title: Title.of("Arriendo"),
      note: null,
      occurredOn: TransactionDate.of(new Date("2026-08-01T12:00:00.000Z")),
      own: {
        categoryId: home.expense.id,
        tagId: null,
        paymentMethodId: home.paymentMethod.id,
      },
      counterpart: {
        categoryId: personal.income.id,
        tagId: null,
        paymentMethodId: personal.paymentMethod.id,
      },
      ...overrides,
    };
  }

  const createTransfer = new CreateTransferUseCase(
    transferRepository,
    itemRepository,
    categoryRepository,
    paymentMethodRepository,
    new GetFamilySummariesQuery(familyRepository),
    new DirectUnitOfWork(),
    eventBus,
  );

  return {
    familyRepository,
    categoryRepository,
    paymentMethodRepository,
    itemRepository,
    transferRepository,
    eventBus,
    userId,
    home,
    personal,
    addFamily,
    outInput,
    createTransfer,
  };
}

type TransferScenario = Awaited<ReturnType<typeof buildTransferScenario>>;

export type { TransferScenario };
export { buildTransferScenario };
