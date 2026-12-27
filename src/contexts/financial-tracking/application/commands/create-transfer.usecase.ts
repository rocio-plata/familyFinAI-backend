// src/contexts/financial-tracking/application/commands/create-transfer.usecase.ts
import type { UnitOfWork } from "../../../../platform/db/unit-of-work.js";
import type { EventBus } from "../../../../platform/events/event-bus.js";
import type { Money } from "../../../../shared-kernel/domain/money.js";
import { CurrencyMismatchError } from "../../../../shared-kernel/errors/currency-mismatch.error.js";
import { DomainError } from "../../../../shared-kernel/errors/domain-error.js";
import type {
  FamilySummary,
  GetFamilySummariesQuery,
} from "../../../family-access/application/queries/get-family-summaries.query.js";
import { NotAFamilyMemberError } from "../../../family-access/domain/errors/not-a-family-member.error.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { UserId } from "../../../family-access/domain/value-objects/user-id.js";
import { FinancialItem } from "../../domain/entities/financial-item.js";
import { Transfer } from "../../domain/entities/transfer.js";
import { CounterpartFamilyNotAccessibleError } from "../../domain/errors/counterpart-family-not-accessible.error.js";
import { TransferAlreadyExistsError } from "../../domain/errors/transfer-already-exists.error.js";
import { TransferCategoryTypeMismatchError } from "../../domain/errors/transfer-category-type-mismatch.error.js";
import { type TransferSide, TransferSideError } from "../../domain/errors/transfer-side.error.js";
import type { CategoryRepository } from "../../domain/repositories/category.repository.js";
import type { FinancialItemRepository } from "../../domain/repositories/financial-item.repository.js";
import type { PaymentMethodRepository } from "../../domain/repositories/payment-method.repository.js";
import type { TransferRepository } from "../../domain/repositories/transfer.repository.js";
import { CategoryAssignmentService } from "../../domain/services/category-assignment.service.js";
import { PaymentMethodAssignmentService } from "../../domain/services/payment-method-assignment.service.js";
import type { CategoryId } from "../../domain/value-objects/category-id.js";
import type { Note } from "../../domain/value-objects/note.js";
import type { PaymentMethodId } from "../../domain/value-objects/payment-method-id.js";
import type { TagId } from "../../domain/value-objects/tag-id.js";
import type { Title } from "../../domain/value-objects/title.js";
import type { TransactionDate } from "../../domain/value-objects/transaction-date.js";
import {
  oppositeDirection,
  type TransferDirection,
  typeForDirection,
} from "../../domain/value-objects/transfer-direction.js";
import type { TransferId } from "../../domain/value-objects/transfer-id.js";

/** Lo que cada familia elige para su parte. */
type TransferPartInput = {
  categoryId: CategoryId;
  tagId: TagId | null;
  paymentMethodId: PaymentMethodId;
};

type CreateTransferInput = {
  /** Lo genera el cliente: repetir el envío con el mismo id no duplica la transferencia. */
  id: TransferId;
  familyId: FamilyId;
  counterpartFamilyId: FamilyId;
  /** Sentido visto desde `familyId`. */
  direction: TransferDirection;
  requestedBy: UserId;
  amount: Money;
  title: Title;
  note: Note | null;
  occurredOn: TransactionDate;
  own: TransferPartInput;
  counterpart: TransferPartInput;
};

type TransferParts = {
  transfer: Transfer;
  own: FinancialItem;
  counterpart: FinancialItem;
};

type SideContext = {
  side: TransferSide;
  family: FamilySummary;
  direction: TransferDirection;
  part: TransferPartInput;
};

class CreateTransferUseCase {
  private readonly categoryAssignment: CategoryAssignmentService;
  private readonly paymentMethodAssignment: PaymentMethodAssignmentService;

  constructor(
    private readonly transferRepository: TransferRepository,
    private readonly itemRepository: FinancialItemRepository,
    categoryRepository: CategoryRepository,
    paymentMethodRepository: PaymentMethodRepository,
    private readonly getFamilySummariesQuery: GetFamilySummariesQuery,
    private readonly unitOfWork: UnitOfWork,
    private readonly eventBus: EventBus,
  ) {
    this.categoryAssignment = new CategoryAssignmentService(categoryRepository);
    this.paymentMethodAssignment = new PaymentMethodAssignmentService(paymentMethodRepository);
  }

  async execute(input: CreateTransferInput): Promise<TransferParts> {
    const transfer = Transfer.create({
      id: input.id,
      familyId: input.familyId,
      counterpartFamilyId: input.counterpartFamilyId,
      direction: input.direction,
      createdBy: input.requestedBy,
    });
    const { ownFamily, counterpartFamily } = await this.requireBothFamilies(input);

    // antes de validar el resto: un reintento debe funcionar aunque algo se haya archivado después
    if (await this.transferRepository.findById(input.id)) return this.replay(input);

    const own = await this.buildPart(input, {
      side: "OWN",
      family: ownFamily,
      direction: input.direction,
      part: input.own,
    });
    const counterpart = await this.buildPart(input, {
      side: "COUNTERPART",
      family: counterpartFamily,
      direction: oppositeDirection(input.direction),
      part: input.counterpart,
    });

    const added = await this.unitOfWork.run(async (tx) => {
      if (!(await this.transferRepository.add(transfer, tx))) return false;
      await this.itemRepository.save(own, tx);
      await this.itemRepository.save(counterpart, tx);
      return true;
    });
    // otra petición simultánea con el mismo id se adelantó
    if (!added) return this.replay(input);

    for (const event of [...own.pullDomainEvents(), ...counterpart.pullDomainEvents()]) {
      await this.eventBus.publish(event);
    }
    return { transfer, own, counterpart };
  }

  private async requireBothFamilies(
    input: CreateTransferInput,
  ): Promise<{ ownFamily: FamilySummary; counterpartFamily: FamilySummary }> {
    const families = await this.getFamilySummariesQuery.execute({
      familyIds: [input.familyId, input.counterpartFamilyId],
    });
    const userId = input.requestedBy.toString();
    const ownFamily = families.get(input.familyId.toString());
    if (!ownFamily?.memberIds.has(userId)) throw new NotAFamilyMemberError();
    const counterpartFamily = families.get(input.counterpartFamilyId.toString());
    if (!counterpartFamily?.memberIds.has(userId)) throw new CounterpartFamilyNotAccessibleError();
    return { ownFamily, counterpartFamily };
  }

  private async buildPart(
    input: CreateTransferInput,
    { side, family, direction, part }: SideContext,
  ): Promise<FinancialItem> {
    const expectedType = typeForDirection(direction);
    const category = await this.onSide(side, async () => {
      if (!family.defaultCurrency.equals(input.amount.currency)) {
        throw new CurrencyMismatchError(
          family.defaultCurrency.toString(),
          input.amount.currency.toString(),
        );
      }
      const resolved = await this.categoryAssignment.resolve(
        family.familyId,
        part.categoryId,
        part.tagId,
      );
      if (resolved.type !== expectedType) {
        throw new TransferCategoryTypeMismatchError(part.categoryId.toString(), expectedType);
      }
      await this.paymentMethodAssignment.assertUsable(family.familyId, part.paymentMethodId);
      return resolved.assignment;
    });

    return FinancialItem.create(
      {
        familyId: family.familyId,
        recordedBy: input.requestedBy,
        paymentMethodId: part.paymentMethodId,
        amount: input.amount,
        category,
        title: input.title,
        occurredOn: input.occurredOn,
        transferId: input.id,
        ...(input.note ? { note: input.note } : {}),
      },
      expectedType,
    );
  }

  private async onSide<T>(side: TransferSide, work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof DomainError) throw new TransferSideError(side, error);
      throw error;
    }
  }

  /** Devuelve la transferencia ya registrada con ese id solo si es exactamente la misma. */
  private async replay(input: CreateTransferInput): Promise<TransferParts> {
    const transfer = await this.transferRepository.findById(input.id);
    const items = await this.itemRepository.findByTransferId(input.id);
    const own = items.find((item) => item.familyId.equals(input.familyId));
    const counterpart = items.find((item) => item.familyId.equals(input.counterpartFamilyId));

    if (
      !transfer?.createdBy.equals(input.requestedBy) ||
      transfer.directionFor(input.familyId) !== input.direction ||
      !own ||
      !counterpart ||
      !hasSameContent(own, input, input.own) ||
      !hasSameContent(counterpart, input, input.counterpart)
    ) {
      throw new TransferAlreadyExistsError(input.id.toString());
    }
    return { transfer, own, counterpart };
  }
}

function hasSameContent(
  item: FinancialItem,
  input: CreateTransferInput,
  part: TransferPartInput,
): boolean {
  return (
    item.amount.equals(input.amount) &&
    item.title.toString() === input.title.toString() &&
    (item.note?.toString() || null) === (input.note?.toString() || null) &&
    item.occurredOn.equals(input.occurredOn) &&
    item.categoryAssignment.categoryId.equals(part.categoryId) &&
    (item.categoryAssignment.tagId?.toString() ?? null) === (part.tagId?.toString() ?? null) &&
    item.paymentMethodId.equals(part.paymentMethodId)
  );
}

export type { CreateTransferInput, TransferPartInput, TransferParts };
export { CreateTransferUseCase };
