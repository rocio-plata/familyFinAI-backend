// src/contexts/budgeting/domain/events/budget-created.event.ts
import { DomainEvent } from "../../../../shared-kernel/domain/domain-event.js";
import type { Money } from "../../../../shared-kernel/domain/money.js";
import type { Period } from "../../../../shared-kernel/domain/period.js";
import type { CategoryId } from "../../../financial-tracking/domain/value-objects/category-id.js";
import type { BudgetId } from "../value-objects/budget-id.js";

class BudgetCreated extends DomainEvent {
  readonly eventName = "budgeting.budget-created";

  constructor(
    readonly budgetId: BudgetId,
    readonly familyId: string,
    readonly categoryId: CategoryId,
    readonly period: Period,
    readonly limitAmount: Money,
  ) {
    super();
  }
}

export { BudgetCreated };
