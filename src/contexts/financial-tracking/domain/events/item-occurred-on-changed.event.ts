// src/contexts/financial-tracking/domain/events/item-occurred-on-changed.event.ts
import { DomainEvent } from "../../../../shared-kernel/domain/domain-event.js";
import type { CategoryId } from "../value-objects/category-id.js";
import type { FinancialItemId } from "../value-objects/financial-item-id.js";
import type { FinancialItemType } from "../value-objects/financial-item-type.js";
import type { PaymentMethodId } from "../value-objects/payment-method-id.js";

class ItemOccurredOnChanged extends DomainEvent {
  readonly eventName = "financial-tracking.item-occurred-on-changed";

  constructor(
    readonly itemId: FinancialItemId,
    readonly familyId: string,
    readonly categoryId: CategoryId,
    readonly paymentMethodId: PaymentMethodId,
    readonly amount: number,
    readonly type: FinancialItemType,
    readonly previousOccurredOn: Date,
    readonly occurredOn: Date,
    readonly currency: string,
  ) {
    super();
  }
}

export { ItemOccurredOnChanged };
