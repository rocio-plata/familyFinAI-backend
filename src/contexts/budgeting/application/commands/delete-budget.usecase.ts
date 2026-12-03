// src/contexts/budgeting/application/commands/delete-budget.usecase.ts
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import { BudgetNotFoundError } from "../../domain/errors/budget-not-found.error.js";
import type { BudgetRepository } from "../../domain/repositories/budget.repository.js";
import type { BudgetId } from "../../domain/value-objects/budget-id.js";

interface DeleteBudgetInput {
  familyId: FamilyId;
  budgetId: BudgetId;
}

class DeleteBudgetUseCase {
  constructor(private readonly budgetRepository: BudgetRepository) {}

  async execute(input: DeleteBudgetInput): Promise<void> {
    const budget = await this.budgetRepository.findById(input.budgetId);
    if (!budget?.familyId.equals(input.familyId)) {
      throw new BudgetNotFoundError(input.budgetId.toString());
    }
    await this.budgetRepository.delete(budget.id);
  }
}

export type { DeleteBudgetInput };
export { DeleteBudgetUseCase };
