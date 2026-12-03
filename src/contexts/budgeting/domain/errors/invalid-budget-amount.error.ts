// src/contexts/budgeting/domain/errors/invalid-budget-amount.error.ts
import { DomainError } from "../../../../shared-kernel/errors/domain-error.js";

class InvalidBudgetAmountError extends DomainError {
  readonly code = "BUDGETING.INVALID_BUDGET_AMOUNT";

  constructor() {
    super("El monto del presupuesto debe ser mayor que cero");
  }
}

export { InvalidBudgetAmountError };
