// src/contexts/budgeting/application/commands/change-budget-amount.usecase.ts
import type { Money } from "../../../../shared-kernel/domain/money.js";
import { CurrencyMismatchError } from "../../../../shared-kernel/errors/currency-mismatch.error.js";
import type { GetFamilyDefaultCurrencyQuery } from "../../../family-access/application/queries/get-family-default-currency.query.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { Budget } from "../../domain/entities/budget.js";
import { BudgetNotFoundError } from "../../domain/errors/budget-not-found.error.js";
import type { BudgetRepository } from "../../domain/repositories/budget.repository.js";
import type { BudgetId } from "../../domain/value-objects/budget-id.js";

interface ChangeBudgetAmountInput {
  familyId: FamilyId;
  budgetId: BudgetId;
  limitAmount: Money;
}

class ChangeBudgetAmountUseCase {
  constructor(
    private readonly budgetRepository: BudgetRepository,
    private readonly getFamilyDefaultCurrencyQuery: GetFamilyDefaultCurrencyQuery,
  ) {}

  async execute(input: ChangeBudgetAmountInput): Promise<Budget> {
    const budget = await this.budgetRepository.findById(input.budgetId);
    if (!budget?.familyId.equals(input.familyId)) {
      throw new BudgetNotFoundError(input.budgetId.toString());
    }
    const familyCurrency = await this.getFamilyDefaultCurrencyQuery.execute({
      familyId: input.familyId,
    });
    if (!familyCurrency.equals(input.limitAmount.currency)) {
      throw new CurrencyMismatchError(
        familyCurrency.toString(),
        input.limitAmount.currency.toString(),
      );
    }

    budget.changeLimitAmount(input.limitAmount);
    await this.budgetRepository.updateLimitAmount(budget);
    return budget;
  }
}

export type { ChangeBudgetAmountInput };
export { ChangeBudgetAmountUseCase };
