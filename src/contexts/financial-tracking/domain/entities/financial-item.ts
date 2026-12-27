// /src/contexts/financial-tracking/domain/entities/financial-item.ts
import { Currency } from "../../../../shared-kernel/domain/currency.js";
import type { DomainEvent } from "../../../../shared-kernel/domain/domain-event.js";
import { Money } from "../../../../shared-kernel/domain/money.js";
import { InvalidAmountError } from "../../../../shared-kernel/errors/invalid-amount.error.js";
import { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import { UserId } from "../../../family-access/domain/value-objects/user-id.js";
import { CannotReclassifyAcrossTypesError } from "../errors/cannot-reclassify-across-types.error.js";
import { ItemAmountChanged } from "../events/item-amount-changed.event.js";
import { ItemDeleted } from "../events/item-deleted.event.js";
import { ItemOccurredOnChanged } from "../events/item-occurred-on-changed.event.js";
import { ItemPaymentMethodChanged } from "../events/item-payment-method-changed.event.js";
import { ItemReclassified } from "../events/item-reclassified.event.js";
import { ItemRecorded } from "../events/item-recorded.event.js";
import { CategoryAssignment } from "../value-objects/category-assignment.js";
import { CategoryId } from "../value-objects/category-id.js";
import { FinancialItemId } from "../value-objects/financial-item-id.js";
import type { FinancialItemType } from "../value-objects/financial-item-type.js";
import { Note } from "../value-objects/note.js";
import { PaymentMethodId } from "../value-objects/payment-method-id.js";
import { TagId } from "../value-objects/tag-id.js";
import { Title } from "../value-objects/title.js";
import { TransactionDate } from "../value-objects/transaction-date.js";
import { TransferId } from "../value-objects/transfer-id.js";

interface CreateFinancialItemProps {
  familyId: FamilyId;
  recordedBy: UserId;
  paymentMethodId: PaymentMethodId;
  amount: Money;
  category: CategoryAssignment;
  title: Title;
  note?: Note;
  occurredOn: TransactionDate;
  /** Transferencia entre familias de la que es una de las dos partes. */
  transferId?: TransferId;
}

interface ReconstituteFinancialItemProps {
  id: string;
  familyId: string;
  recordedBy: string;
  paymentMethodId: string;
  type: FinancialItemType;
  amount: number;
  currency: string;
  categoryId: string;
  tagId: string | null;
  title: string;
  note: string | null;
  occurredOn: Date;
  createdAt: Date;
  transferId?: string | null;
}

class FinancialItem {
  private domainEvents: DomainEvent[] = [];

  private constructor(
    private readonly _id: FinancialItemId,
    private readonly _familyId: FamilyId,
    private readonly _recordedBy: UserId,
    private _paymentMethodId: PaymentMethodId,
    private _type: FinancialItemType,
    private _amount: Money,
    private _category: CategoryAssignment,
    private _title: Title,
    private _note: Note | null,
    private _occurredOn: TransactionDate,
    private readonly _createdAt: Date,
    private readonly _transferId: TransferId | null,
  ) {}

  get id(): FinancialItemId {
    return this._id;
  }
  get familyId(): FamilyId {
    return this._familyId;
  }
  get recordedBy(): UserId {
    return this._recordedBy;
  }
  get paymentMethodId(): PaymentMethodId {
    return this._paymentMethodId;
  }
  get type(): FinancialItemType {
    return this._type;
  }
  get amount(): Money {
    return this._amount;
  }
  get categoryAssignment(): CategoryAssignment {
    return this._category;
  }
  get title(): Title {
    return this._title;
  }
  get note(): Note | null {
    return this._note;
  }
  get occurredOn(): TransactionDate {
    return this._occurredOn;
  }
  get createdAt(): Date {
    return this._createdAt;
  }
  get transferId(): TransferId | null {
    return this._transferId;
  }

  static create(props: CreateFinancialItemProps, resolvedType: FinancialItemType): FinancialItem {
    if (!props.amount.isPositive()) throw new InvalidAmountError("debe ser mayor que cero");

    const item = new FinancialItem(
      FinancialItemId.generate(),
      props.familyId,
      props.recordedBy,
      props.paymentMethodId,
      resolvedType,
      props.amount,
      props.category,
      props.title,
      props.note ?? null,
      props.occurredOn,
      new Date(),
      props.transferId ?? null,
    );

    item.domainEvents.push(
      new ItemRecorded(
        item.id,
        item.familyId.toString(),
        item.categoryAssignment.categoryId,
        item.categoryAssignment.tagId,
        item.amount.amount,
        item.type,
        item.occurredOn.value,
        item.amount.currency.toString(),
        item.paymentMethodId,
      ),
    );
    return item;
  }

  static reconstitute(props: ReconstituteFinancialItemProps): FinancialItem {
    return new FinancialItem(
      FinancialItemId.of(props.id),
      FamilyId.of(props.familyId),
      UserId.of(props.recordedBy),
      PaymentMethodId.of(props.paymentMethodId),
      props.type,
      Money.of(props.amount, Currency.of(props.currency)),
      CategoryAssignment.of(
        CategoryId.of(props.categoryId),
        props.tagId ? TagId.of(props.tagId) : null,
      ),
      Title.of(props.title),
      props.note === null ? null : Note.of(props.note),
      TransactionDate.of(props.occurredOn),
      props.createdAt,
      props.transferId ? TransferId.of(props.transferId) : null,
    );
  }

  reclassify(newCategory: CategoryAssignment, newCategoryType: FinancialItemType): void {
    if (newCategoryType !== this._type) {
      throw new CannotReclassifyAcrossTypesError(this._type, newCategoryType);
    }
    const previousCategory = this._category;
    this._category = newCategory;
    this.domainEvents.push(
      new ItemReclassified(
        this.id,
        this.familyId.toString(),
        previousCategory.categoryId,
        newCategory.categoryId,
        previousCategory.tagId,
        newCategory.tagId,
        this.type,
        this.occurredOn.value,
        this.amount.amount,
        this.amount.currency.toString(),
      ),
    );
  }

  changePaymentMethod(newPaymentMethodId: PaymentMethodId): void {
    const previousPaymentMethodId = this._paymentMethodId;
    this._paymentMethodId = newPaymentMethodId;
    this.domainEvents.push(
      new ItemPaymentMethodChanged(
        this.id,
        this.familyId.toString(),
        previousPaymentMethodId,
        newPaymentMethodId,
        this.amount.amount,
        this.type,
        this.occurredOn.value,
        this.amount.currency.toString(),
      ),
    );
  }

  updateAmount(newAmount: Money): void {
    const previousAmount = this._amount.amount;
    this._amount = newAmount;
    this.domainEvents.push(
      new ItemAmountChanged(
        this.id,
        this.familyId.toString(),
        this.categoryAssignment.categoryId,
        this.type,
        this.occurredOn.value,
        previousAmount,
        newAmount.amount,
        newAmount.currency.toString(),
        this.paymentMethodId,
      ),
    );
  }

  updateOccurredOn(newDate: TransactionDate): void {
    const previousOccurredOn = this._occurredOn;
    if (previousOccurredOn.equals(newDate)) return;
    this._occurredOn = newDate;
    this.domainEvents.push(
      new ItemOccurredOnChanged(
        this.id,
        this.familyId.toString(),
        this.categoryAssignment.categoryId,
        this.paymentMethodId,
        this.amount.amount,
        this.type,
        previousOccurredOn.value,
        newDate.value,
        this.amount.currency.toString(),
      ),
    );
  }

  updateTitle(newTitle: Title): void {
    this._title = newTitle;
  }

  updateNote(newNote: Note | null): void {
    this._note = newNote;
  }

  /** Registra su eliminación, para que otros contextos reviertan el efecto de `ItemRecorded`. */
  markAsDeleted(): void {
    this.domainEvents.push(
      new ItemDeleted(
        this.id,
        this.familyId.toString(),
        this.categoryAssignment.categoryId,
        this.categoryAssignment.tagId,
        this.amount.amount,
        this.type,
        this.occurredOn.value,
        this.amount.currency.toString(),
        this.paymentMethodId,
      ),
    );
  }

  pullDomainEvents(): DomainEvent[] {
    const events = this.domainEvents;
    this.domainEvents = [];
    return events;
  }
}

export type { CreateFinancialItemProps, ReconstituteFinancialItemProps };
export { FinancialItem };
