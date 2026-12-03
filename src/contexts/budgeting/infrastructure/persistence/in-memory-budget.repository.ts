// src/contexts/budgeting/infrastructure/persistence/in-memory-budget.repository.ts
import type { Period } from "../../../../shared-kernel/domain/period.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { CategoryId } from "../../../financial-tracking/domain/value-objects/category-id.js";
import type { Budget } from "../../domain/entities/budget.js";
import { BudgetPeriodNotEmptyError } from "../../domain/errors/budget-period-not-empty.error.js";
import { DuplicateBudgetError } from "../../domain/errors/duplicate-budget.error.js";
import type { BudgetRepository } from "../../domain/repositories/budget.repository.js";
import type { BudgetId } from "../../domain/value-objects/budget-id.js";

class InMemoryBudgetRepository implements BudgetRepository {
  private readonly budgets = new Map<string, Budget>();

  async insert(budget: Budget): Promise<void> {
    const duplicate = this.inPeriod(budget.familyId, budget.period).some((candidate) =>
      candidate.categoryId.equals(budget.categoryId),
    );
    if (duplicate) {
      throw new DuplicateBudgetError(budget.categoryId.toString(), budget.period.toString());
    }
    this.budgets.set(budget.id.toString(), budget);
  }

  async insertIntoEmptyPeriod(
    familyId: FamilyId,
    period: Period,
    budgets: Budget[],
  ): Promise<void> {
    if (this.inPeriod(familyId, period).length > 0) {
      throw new BudgetPeriodNotEmptyError(period.toString());
    }
    for (const budget of budgets) {
      this.budgets.set(budget.id.toString(), budget);
    }
  }

  async updateLimitAmount(budget: Budget): Promise<void> {
    if (this.budgets.has(budget.id.toString())) {
      this.budgets.set(budget.id.toString(), budget);
    }
  }

  async findById(id: BudgetId): Promise<Budget | null> {
    return this.budgets.get(id.toString()) ?? null;
  }

  async findByFamilyIdAndPeriod(familyId: FamilyId, period: Period): Promise<Budget[]> {
    return this.inPeriod(familyId, period);
  }

  async existsByFamilyIdFromPeriod(familyId: FamilyId, period: Period): Promise<boolean> {
    return [...this.budgets.values()].some(
      (budget) => budget.familyId.equals(familyId) && !period.isAfter(budget.period),
    );
  }

  async delete(id: BudgetId): Promise<void> {
    this.budgets.delete(id.toString());
  }

  async deleteByCategoryId(familyId: FamilyId, categoryId: CategoryId): Promise<void> {
    for (const [id, budget] of this.budgets) {
      if (budget.familyId.equals(familyId) && budget.categoryId.equals(categoryId)) {
        this.budgets.delete(id);
      }
    }
  }

  private inPeriod(familyId: FamilyId, period: Period): Budget[] {
    return [...this.budgets.values()].filter(
      (budget) => budget.familyId.equals(familyId) && budget.period.equals(period),
    );
  }
}

export { InMemoryBudgetRepository };
