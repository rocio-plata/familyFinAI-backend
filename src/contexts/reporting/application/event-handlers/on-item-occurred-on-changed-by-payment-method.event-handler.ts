// src/contexts/reporting/application/event-handlers/on-item-occurred-on-changed-by-payment-method.event-handler.ts
import { Currency } from "../../../../shared-kernel/domain/currency.js";
import { Money } from "../../../../shared-kernel/domain/money.js";
import { Period } from "../../../../shared-kernel/domain/period.js";
import { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { ItemOccurredOnChanged } from "../../../financial-tracking/domain/events/item-occurred-on-changed.event.js";
import { PaymentMethodPeriodAggregate } from "../../domain/entities/payment-method-period-aggregate.js";
import type { PaymentMethodPeriodAggregateRepository } from "../../domain/repositories/payment-method-period-aggregate.repository.js";

class OnItemOccurredOnChangedByPaymentMethodEventHandler {
  constructor(private readonly repository: PaymentMethodPeriodAggregateRepository) {}

  async handle(event: ItemOccurredOnChanged): Promise<void> {
    const previousPeriod = Period.fromDate(event.previousOccurredOn);
    const newPeriod = Period.fromDate(event.occurredOn);
    if (previousPeriod.equals(newPeriod)) return;

    const familyId = FamilyId.of(event.familyId);
    const currency = Currency.of(event.currency);
    const amount = Money.of(event.amount, currency);
    const previousAggregate = (
      await this.repository.findByFamilyIdAndPeriod(familyId, previousPeriod)
    ).find((aggregate) => aggregate.paymentMethodId.equals(event.paymentMethodId));
    const newAggregate =
      (await this.repository.findByFamilyIdAndPeriod(familyId, newPeriod)).find((aggregate) =>
        aggregate.paymentMethodId.equals(event.paymentMethodId),
      ) ??
      PaymentMethodPeriodAggregate.create(familyId, event.paymentMethodId, newPeriod, currency);

    if (previousAggregate) {
      previousAggregate.removeItem(event.type, amount);
      await this.repository.save(previousAggregate);
    }
    newAggregate.registerItem(event.type, amount);
    await this.repository.save(newAggregate);
  }
}

export { OnItemOccurredOnChangedByPaymentMethodEventHandler };
