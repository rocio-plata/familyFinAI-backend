// src/contexts/reporting/application/event-handlers/on-item-occurred-on-changed.event-handler.ts
import { Currency } from "../../../../shared-kernel/domain/currency.js";
import { Money } from "../../../../shared-kernel/domain/money.js";
import { Period } from "../../../../shared-kernel/domain/period.js";
import { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { ItemOccurredOnChanged } from "../../../financial-tracking/domain/events/item-occurred-on-changed.event.js";
import { CategoryPeriodAggregate } from "../../domain/entities/category-period-aggregate.js";
import type { CategoryPeriodAggregateRepository } from "../../domain/repositories/category-period-aggregate.repository.js";

class OnItemOccurredOnChangedEventHandler {
  constructor(private readonly aggregateRepository: CategoryPeriodAggregateRepository) {}

  async handle(event: ItemOccurredOnChanged): Promise<void> {
    const previousPeriod = Period.fromDate(event.previousOccurredOn);
    const newPeriod = Period.fromDate(event.occurredOn);
    if (previousPeriod.equals(newPeriod)) return;

    const familyId = FamilyId.of(event.familyId);
    const currency = Currency.of(event.currency);
    const amount = Money.of(event.amount, currency);
    const previousAggregate = (
      await this.aggregateRepository.findByFamilyIdAndPeriod(familyId, previousPeriod)
    ).find((aggregate) => aggregate.categoryId.equals(event.categoryId));
    const newAggregate =
      (await this.aggregateRepository.findByFamilyIdAndPeriod(familyId, newPeriod)).find(
        (aggregate) => aggregate.categoryId.equals(event.categoryId),
      ) ?? CategoryPeriodAggregate.create(familyId, event.categoryId, newPeriod, currency);

    if (previousAggregate) {
      previousAggregate.removeItem(event.type, amount);
      await this.aggregateRepository.save(previousAggregate);
    }
    newAggregate.registerItem(event.type, amount);
    await this.aggregateRepository.save(newAggregate);
  }
}

export { OnItemOccurredOnChangedEventHandler };
