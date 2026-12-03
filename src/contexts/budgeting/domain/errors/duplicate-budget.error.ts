// src/contexts/budgeting/domain/errors/duplicate-budget.error.ts
import { DomainError } from "../../../../shared-kernel/errors/domain-error.js";

class DuplicateBudgetError extends DomainError {
  readonly code = "BUDGETING.DUPLICATE_BUDGET";

  constructor(categoryId: string, period: string) {
    super(`Ya existe un presupuesto para la categoría ${categoryId} en ${period}`);
  }
}

export { DuplicateBudgetError };
