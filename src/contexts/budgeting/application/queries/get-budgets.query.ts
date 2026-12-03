// src/contexts/budgeting/application/queries/get-budgets.query.ts
import type { Period } from "../../../../shared-kernel/domain/period.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { Budget } from "../../domain/entities/budget.js";
import type { BudgetRepository } from "../../domain/repositories/budget.repository.js";

interface GetBudgetsInput {
  familyId: FamilyId;
  period: Period;
}

class GetBudgetsQuery {
  constructor(private readonly budgetRepository: BudgetRepository) {}

  execute(input: GetBudgetsInput): Promise<Budget[]> {
    return this.budgetRepository.findByFamilyIdAndPeriod(input.familyId, input.period);
  }
}

export type { GetBudgetsInput };
export { GetBudgetsQuery };
