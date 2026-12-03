// src/contexts/budgeting/application/commands/copy-previous-month-budgets.usecase.ts
import type { EventBus } from "../../../../platform/events/event-bus.js";
import type { Period } from "../../../../shared-kernel/domain/period.js";
import { CurrencyMismatchError } from "../../../../shared-kernel/errors/currency-mismatch.error.js";
import type { GetFamilyDefaultCurrencyQuery } from "../../../family-access/application/queries/get-family-default-currency.query.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { GetCategoriesQuery } from "../../../financial-tracking/application/queries/get-categories.query.js";
import { CategoryStatus } from "../../../financial-tracking/domain/value-objects/category-status.js";
import { Budget } from "../../domain/entities/budget.js";
import { BudgetPeriodNotEmptyError } from "../../domain/errors/budget-period-not-empty.error.js";
import { NoBudgetsToCopyError } from "../../domain/errors/no-budgets-to-copy.error.js";
import { BudgetCreated } from "../../domain/events/budget-created.event.js";
import type { BudgetRepository } from "../../domain/repositories/budget.repository.js";

interface CopyPreviousMonthBudgetsInput {
  familyId: FamilyId;
  period: Period;
}

interface CopyPreviousMonthBudgetsResult {
  budgets: Budget[];
  omittedArchivedCount: number;
}

class CopyPreviousMonthBudgetsUseCase {
  constructor(
    private readonly budgetRepository: BudgetRepository,
    private readonly getCategoriesQuery: GetCategoriesQuery,
    private readonly getFamilyDefaultCurrencyQuery: GetFamilyDefaultCurrencyQuery,
    private readonly eventBus: EventBus,
  ) {}

  async execute(input: CopyPreviousMonthBudgetsInput): Promise<CopyPreviousMonthBudgetsResult> {
    const { familyId, period } = input;
    const existing = await this.budgetRepository.findByFamilyIdAndPeriod(familyId, period);
    if (existing.length > 0) {
      throw new BudgetPeriodNotEmptyError(period.toString());
    }
    const previousPeriod = period.previous();
    const previous = await this.budgetRepository.findByFamilyIdAndPeriod(familyId, previousPeriod);
    if (previous.length === 0) {
      throw new NoBudgetsToCopyError(previousPeriod.toString());
    }

    const categories = await this.getCategoriesQuery.execute({
      familyId,
      includeDeprecated: true,
    });
    const activeCategoryIds = new Set(
      categories
        .filter((category) => category.status === CategoryStatus.Active)
        .map((category) => category.id.toString()),
    );
    const copyable = previous.filter((budget) =>
      activeCategoryIds.has(budget.categoryId.toString()),
    );

    // Los montos no se convierten: si la familia cambió de moneda no se copia nada.
    const familyCurrency = await this.getFamilyDefaultCurrencyQuery.execute({ familyId });
    for (const budget of copyable) {
      if (!familyCurrency.equals(budget.limitAmount.currency)) {
        throw new CurrencyMismatchError(
          familyCurrency.toString(),
          budget.limitAmount.currency.toString(),
        );
      }
    }

    const budgets = copyable.map((budget) =>
      Budget.create(familyId, budget.categoryId, period, budget.limitAmount),
    );
    await this.budgetRepository.insertIntoEmptyPeriod(familyId, period, budgets);
    for (const budget of budgets) {
      await this.eventBus.publish(
        new BudgetCreated(
          budget.id,
          familyId.toString(),
          budget.categoryId,
          budget.period,
          budget.limitAmount,
        ),
      );
    }
    return { budgets, omittedArchivedCount: previous.length - copyable.length };
  }
}

export type { CopyPreviousMonthBudgetsInput, CopyPreviousMonthBudgetsResult };
export { CopyPreviousMonthBudgetsUseCase };
