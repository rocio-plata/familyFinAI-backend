// /src/contexts/financial-tracking/application/commands/update-financial-item.usecase.ts
import type { EventBus } from "../../../../platform/events/event-bus.js";
import type { Money } from "../../../../shared-kernel/domain/money.js";
import { CurrencyMismatchError } from "../../../../shared-kernel/errors/currency-mismatch.error.js";
import type { GetFamilyDefaultCurrencyQuery } from "../../../family-access/application/queries/get-family-default-currency.query.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { FinancialItem } from "../../domain/entities/financial-item.js";
import { FinancialItemNotFoundError } from "../../domain/errors/financial-item-not-found.error.js";
import type { FinancialItemRepository } from "../../domain/repositories/financial-item.repository.js";
import type { PaymentMethodRepository } from "../../domain/repositories/payment-method.repository.js";
import { PaymentMethodAssignmentService } from "../../domain/services/payment-method-assignment.service.js";
import type { Note } from "../../domain/value-objects/note.js";
import type { PaymentMethodId } from "../../domain/value-objects/payment-method-id.js";
import type { Title } from "../../domain/value-objects/title.js";
import type { TransactionDate } from "../../domain/value-objects/transaction-date.js";
import type { TransferPartWriter } from "../transfer-part-writer.js";

interface UpdateFinancialItemInput {
  familyId: FamilyId;
  itemId: FinancialItem["id"];
  amount?: Money;
  occurredOn?: TransactionDate;
  title?: Title;
  note?: Note | null;
  paymentMethodId?: PaymentMethodId;
}

class UpdateFinancialItemUseCase {
  private readonly paymentMethodAssignment: PaymentMethodAssignmentService;

  constructor(
    private readonly itemRepository: FinancialItemRepository,
    private readonly eventBus: EventBus,
    paymentMethodRepository: PaymentMethodRepository,
    private readonly transferPartWriter: TransferPartWriter,
    private readonly getFamilyDefaultCurrencyQuery?: GetFamilyDefaultCurrencyQuery,
  ) {
    this.paymentMethodAssignment = new PaymentMethodAssignmentService(paymentMethodRepository);
  }

  async execute(input: UpdateFinancialItemInput): Promise<FinancialItem> {
    // 1. Buscar el item
    const item = await this.itemRepository.findById(input.itemId);
    if (!item) {
      throw new FinancialItemNotFoundError(input.itemId.toString());
    }

    // 2. Validar que pertenezca a la familia
    if (item.familyId.toString() !== input.familyId.toString()) {
      throw new FinancialItemNotFoundError(input.itemId.toString());
    }

    // una parte de una transferencia aún unida no se cambia por separado
    await this.transferPartWriter.assertIndependent(item);

    if (input.amount !== undefined && this.getFamilyDefaultCurrencyQuery) {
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

    if (input.paymentMethodId) {
      await this.paymentMethodAssignment.assertUsable(input.familyId, input.paymentMethodId);
      item.changePaymentMethod(input.paymentMethodId);
    }

    // 3. Aplicar cambios a cada campo presente
    if (input.amount !== undefined) {
      item.updateAmount(input.amount);
    }

    if (input.occurredOn !== undefined) {
      item.updateOccurredOn(input.occurredOn);
    }

    if (input.title !== undefined) {
      item.updateTitle(input.title);
    }

    if (input.note !== undefined) {
      item.updateNote(input.note);
    }

    // 4. Persistir
    await this.transferPartWriter.write(item, (tx) => this.itemRepository.save(item, tx));

    // 5. Publicar eventos
    const events = item.pullDomainEvents();
    for (const event of events) {
      await this.eventBus.publish(event);
    }

    return item;
  }
}

export { UpdateFinancialItemUseCase };
