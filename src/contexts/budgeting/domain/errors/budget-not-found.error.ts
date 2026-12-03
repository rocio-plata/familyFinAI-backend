// src/contexts/budgeting/domain/errors/budget-not-found.error.ts
import { DomainError } from "../../../../shared-kernel/errors/domain-error.js";

class BudgetNotFoundError extends DomainError {
  readonly code = "BUDGETING.BUDGET_NOT_FOUND";

  constructor(id: string) {
    super(`No se encontró el presupuesto ${id}`);
  }
}

export { BudgetNotFoundError };
