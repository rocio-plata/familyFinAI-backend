// /src/contexts/financial-tracking/application/commands/create-financial-item.usecase.ts
import type { EventBus } from "../../../../platform/events/event-bus.js";
import type { Money } from "../../../../shared-kernel/domain/money.js";
import { CurrencyMismatchError } from "../../../../shared-kernel/errors/currency-mismatch.error.js";
import type { GetFamilyDefaultCurrencyQuery } from "../../../family-access/application/queries/get-family-default-currency.query.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { UserId } from "../../../family-access/domain/value-objects/user-id.js";
import {
  type CreateFinancialItemProps,
  FinancialItem,
} from "../../domain/entities/financial-item.js";
import { NoDefaultPaymentMethodSetError } from "../../domain/errors/no-default-payment-method-set.error.js";
import type { CategoryRepository } from "../../domain/repositories/category.repository.js";
import type { FinancialItemRepository } from "../../domain/repositories/financial-item.repository.js";
import type { PaymentMethodRepository } from "../../domain/repositories/payment-method.repository.js";
import type { UserPaymentMethodPreferenceRepository } from "../../domain/repositories/user-payment-method-preference.repository.js";
import { CategoryAssignmentService } from "../../domain/services/category-assignment.service.js";
import { PaymentMethodAssignmentService } from "../../domain/services/payment-method-assignment.service.js";
import type { CategoryId } from "../../domain/value-objects/category-id.js";
import type { Note } from "../../domain/value-objects/note.js";
import type { PaymentMethodId } from "../../domain/value-objects/payment-method-id.js";
import type { TagId } from "../../domain/value-objects/tag-id.js";
import type { Title } from "../../domain/value-objects/title.js";
import type { TransactionDate } from "../../domain/value-objects/transaction-date.js";

interface CreateFinancialItemInput {
  familyId: FamilyId;
  recordedBy: UserId;
  paymentMethodId?: PaymentMethodId;
  amount: Money;
  categoryId: CategoryId;
  tagId: TagId | null;
  title: Title;
  note?: Note;
  occurredOn: TransactionDate;
}

class CreateFinancialItemUseCase {
  private readonly categoryAssignment: CategoryAssignmentService;
  private readonly paymentMethodAssignment: PaymentMethodAssignmentService;

  constructor(
    private readonly itemRepository: FinancialItemRepository,
    categoryRepository: CategoryRepository,
    private readonly eventBus: EventBus,
    paymentMethodRepository: PaymentMethodRepository,
    private readonly preferenceRepository: UserPaymentMethodPreferenceRepository,
    private readonly getFamilyDefaultCurrencyQuery?: GetFamilyDefaultCurrencyQuery,
  ) {
    this.categoryAssignment = new CategoryAssignmentService(categoryRepository);
    this.paymentMethodAssignment = new PaymentMethodAssignmentService(paymentMethodRepository);
  }

  async execute(input: CreateFinancialItemInput): Promise<FinancialItem> {
    if (this.getFamilyDefaultCurrencyQuery) {
      const familyCurrency = await this.getFamilyDefaultCurrencyQuery.execute({
        familyId: input.familyId,
      });
      if (!familyCurrency.equals(input.amount.currency)) {
        throw new CurrencyMismatchError(
          familyCurrency.toString(),
          input.amount.currency.toString(),
        );
      }
    }
    const paymentMethodId = await this.resolvePaymentMethodId(input);
    await this.paymentMethodAssignment.assertUsable(input.familyId, paymentMethodId);

    // 1. Validar categoría y tag: de la familia y activos
    const { assignment, type } = await this.categoryAssignment.resolve(
      input.familyId,
      input.categoryId,
      input.tagId,
    );

    // 2. Crear el FinancialItem
    const props: CreateFinancialItemProps = {
      familyId: input.familyId,
      recordedBy: input.recordedBy,
      paymentMethodId,
      amount: input.amount,
      category: assignment,
      title: input.title,
      occurredOn: input.occurredOn,
      ...(input.note && { note: input.note }),
    };
    const item = FinancialItem.create(props, type);

    // 3. Persistir
    await this.itemRepository.save(item);

    // 4. Publicar eventos
    for (const event of item.pullDomainEvents()) {
      await this.eventBus.publish(event);
    }

    return item;
  }

  private async resolvePaymentMethodId(input: CreateFinancialItemInput): Promise<PaymentMethodId> {
    if (input.paymentMethodId) return input.paymentMethodId;

    const preference = await this.preferenceRepository.findByUserAndFamily(
      input.recordedBy,
      input.familyId,
    );
    if (!preference) throw new NoDefaultPaymentMethodSetError();

    return preference.defaultPaymentMethodId;
  }
}

export { CreateFinancialItemUseCase };
