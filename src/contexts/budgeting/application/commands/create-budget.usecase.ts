// src/contexts/budgeting/application/commands/create-budget.usecase.ts
import type { EventBus } from "../../../../platform/events/event-bus.js";
import type { Money } from "../../../../shared-kernel/domain/money.js";
import type { Period } from "../../../../shared-kernel/domain/period.js";
import { CurrencyMismatchError } from "../../../../shared-kernel/errors/currency-mismatch.error.js";
import { FamilyNotFoundError } from "../../../family-access/domain/errors/family-not-found.error.js";
import type { FamilyRepository } from "../../../family-access/domain/repositories/family.repository.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { GetCategoriesQuery } from "../../../financial-tracking/application/queries/get-categories.query.js";
import { CategoryNotActiveError } from "../../../financial-tracking/domain/errors/category-not-active.error.js";
import { CategoryNotFoundError } from "../../../financial-tracking/domain/errors/category-not-found.error.js";
import type { CategoryId } from "../../../financial-tracking/domain/value-objects/category-id.js";
import { CategoryStatus } from "../../../financial-tracking/domain/value-objects/category-status.js";
import { FinancialItemType } from "../../../financial-tracking/domain/value-objects/financial-item-type.js";
import { Budget } from "../../domain/entities/budget.js";
import { CategoryNotExpenseError } from "../../domain/errors/category-not-expense.error.js";
import { BudgetCreated } from "../../domain/events/budget-created.event.js";
import type { BudgetRepository } from "../../domain/repositories/budget.repository.js";

interface CreateBudgetInput {
  familyId: FamilyId;
  categoryId: CategoryId;
  period: Period;
  limitAmount: Money;
}

class CreateBudgetUseCase {
  constructor(
    private readonly familyRepository: FamilyRepository,
    private readonly getCategoriesQuery: GetCategoriesQuery,
    private readonly budgetRepository: BudgetRepository,
    private readonly eventBus: EventBus,
  ) {}

  async execute(input: CreateBudgetInput): Promise<Budget> {
    const family = await this.familyRepository.findById(input.familyId);
    if (!family) {
      throw new FamilyNotFoundError(input.familyId);
    }
    if (!family.defaultCurrency.equals(input.limitAmount.currency)) {
      throw new CurrencyMismatchError(
        family.defaultCurrency.toString(),
        input.limitAmount.currency.toString(),
      );
    }

    const categories = await this.getCategoriesQuery.execute({
      familyId: input.familyId,
      includeDeprecated: true,
    });
    const category = categories.find((candidate) => candidate.id.equals(input.categoryId));
    if (!category) {
      throw new CategoryNotFoundError(input.categoryId.toString());
    }
    if (category.status !== CategoryStatus.Active) {
      throw new CategoryNotActiveError(input.categoryId.toString());
    }
    if (category.type !== FinancialItemType.Expense) {
      throw new CategoryNotExpenseError(input.categoryId.toString());
    }

    const budget = Budget.create(input.familyId, input.categoryId, input.period, input.limitAmount);
    await this.budgetRepository.insert(budget);
    await this.eventBus.publish(
      new BudgetCreated(
        budget.id,
        budget.familyId.toString(),
        budget.categoryId,
        budget.period,
        budget.limitAmount,
      ),
    );
    return budget;
  }
}

export type { CreateBudgetInput };
export { CreateBudgetUseCase };
