// src/contexts/budgeting/domain/repositories/budget.repository.ts
import type { Period } from "../../../../shared-kernel/domain/period.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { CategoryId } from "../../../financial-tracking/domain/value-objects/category-id.js";
import type { Budget } from "../entities/budget.js";
import type { BudgetId } from "../value-objects/budget-id.js";

interface BudgetRepository {
  // Lanza DuplicateBudgetError si la categoría ya tiene presupuesto en ese mes.
  insert(budget: Budget): Promise<void>;
  // Todo o nada: lanza BudgetPeriodNotEmptyError si el mes ya tiene algún presupuesto.
  insertIntoEmptyPeriod(familyId: FamilyId, period: Period, budgets: Budget[]): Promise<void>;
  updateLimitAmount(budget: Budget): Promise<void>;
  findById(id: BudgetId): Promise<Budget | null>;
  findByFamilyIdAndPeriod(familyId: FamilyId, period: Period): Promise<Budget[]>;
  existsByFamilyIdFromPeriod(familyId: FamilyId, period: Period): Promise<boolean>;
  delete(id: BudgetId): Promise<void>;
  deleteByCategoryId(familyId: FamilyId, categoryId: CategoryId): Promise<void>;
}

export type { BudgetRepository };
