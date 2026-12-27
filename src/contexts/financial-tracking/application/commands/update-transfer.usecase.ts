// src/contexts/financial-tracking/application/commands/update-transfer.usecase.ts
import type { UnitOfWork } from "../../../../platform/db/unit-of-work.js";
import type { EventBus } from "../../../../platform/events/event-bus.js";
import type { Money } from "../../../../shared-kernel/domain/money.js";
import type { GetFamilySummariesQuery } from "../../../family-access/application/queries/get-family-summaries.query.js";
import type { FinancialItem } from "../../domain/entities/financial-item.js";
import type { CategoryRepository } from "../../domain/repositories/category.repository.js";
import type { FinancialItemRepository } from "../../domain/repositories/financial-item.repository.js";
import type { PaymentMethodRepository } from "../../domain/repositories/payment-method.repository.js";
import type { TransferRepository } from "../../domain/repositories/transfer.repository.js";
import type { CategoryAssignment } from "../../domain/value-objects/category-assignment.js";
import type { Note } from "../../domain/value-objects/note.js";
import type { PaymentMethodId } from "../../domain/value-objects/payment-method-id.js";
import type { Title } from "../../domain/value-objects/title.js";
import type { TransactionDate } from "../../domain/value-objects/transaction-date.js";
import {
  loadTransferParts,
  lockLinkedTransfer,
  type ManageableTransferInput,
  requireManageableTransfer,
  type TransferParts,
} from "../transfer-access.js";
import {
  type CategoryChoice,
  type TransferPartContext,
  TransferPartValidator,
} from "../transfer-part-validator.js";

/** Cambios de una de las partes; lo que falta se conserva, aunque esté archivado. */
type TransferPartChange = {
  category?: CategoryChoice;
  paymentMethodId?: PaymentMethodId;
};

type CommonChanges = {
  amount?: Money;
  title?: Title;
  note?: Note | null;
  occurredOn?: TransactionDate;
};

type UpdateTransferInput = ManageableTransferInput &
  CommonChanges & {
    own?: TransferPartChange;
    counterpart?: TransferPartChange;
  };

type ResolvedPartChange = {
  category?: CategoryAssignment;
  paymentMethodId?: PaymentMethodId;
};

/** Cambia las dos partes a la vez, o ninguna. Las familias y el sentido no se pueden cambiar. */
class UpdateTransferUseCase {
  private readonly validator: TransferPartValidator;

  constructor(
    private readonly transferRepository: TransferRepository,
    private readonly itemRepository: FinancialItemRepository,
    categoryRepository: CategoryRepository,
    paymentMethodRepository: PaymentMethodRepository,
    private readonly getFamilySummariesQuery: GetFamilySummariesQuery,
    private readonly unitOfWork: UnitOfWork,
    private readonly eventBus: EventBus,
  ) {
    this.validator = new TransferPartValidator(categoryRepository, paymentMethodRepository);
  }

  async execute(input: UpdateTransferInput): Promise<TransferParts> {
    const { transfer, ownFamily, counterpartFamily } = await requireManageableTransfer(
      this.transferRepository,
      this.getFamilySummariesQuery,
      input,
    );
    const ownChange = await this.resolveChange(
      { side: "OWN", family: ownFamily, direction: transfer.directionFor(ownFamily.familyId) },
      input.amount,
      input.own,
    );
    const counterpartChange = await this.resolveChange(
      {
        side: "COUNTERPART",
        family: counterpartFamily,
        direction: transfer.directionFor(counterpartFamily.familyId),
      },
      input.amount,
      input.counterpart,
    );

    const parts = await this.unitOfWork.run(async (tx) => {
      const locked = await lockLinkedTransfer(this.transferRepository, transfer.id, tx);
      const current = await loadTransferParts(this.itemRepository, locked, input.familyId, tx);
      applyChanges(current.own, input, ownChange);
      applyChanges(current.counterpart, input, counterpartChange);
      await this.itemRepository.save(current.own, tx);
      await this.itemRepository.save(current.counterpart, tx);
      return current;
    });

    for (const event of [
      ...parts.own.pullDomainEvents(),
      ...parts.counterpart.pullDomainEvents(),
    ]) {
      await this.eventBus.publish(event);
    }
    return parts;
  }

  private async resolveChange(
    context: TransferPartContext,
    amount: Money | undefined,
    change: TransferPartChange | undefined,
  ): Promise<ResolvedPartChange> {
    if (amount) await this.validator.assertCurrency(context, amount);
    const resolved: ResolvedPartChange = {};
    if (change?.category) {
      resolved.category = await this.validator.resolveCategory(context, change.category);
    }
    if (change?.paymentMethodId) {
      await this.validator.assertPaymentMethod(context, change.paymentMethodId);
      resolved.paymentMethodId = change.paymentMethodId;
    }
    return resolved;
  }
}

function applyChanges(
  item: FinancialItem,
  common: CommonChanges,
  { category, paymentMethodId }: ResolvedPartChange,
): void {
  if (category) item.reclassify(category, item.type);
  if (paymentMethodId) item.changePaymentMethod(paymentMethodId);
  if (common.amount) item.updateAmount(common.amount);
  if (common.occurredOn) item.updateOccurredOn(common.occurredOn);
  if (common.title) item.updateTitle(common.title);
  if (common.note !== undefined) item.updateNote(common.note);
}

export type { TransferPartChange, UpdateTransferInput };
export { UpdateTransferUseCase };
