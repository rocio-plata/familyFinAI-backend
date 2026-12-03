// src/contexts/budgeting/domain/errors/budget-period-not-empty.error.ts
import { DomainError } from "../../../../shared-kernel/errors/domain-error.js";

class BudgetPeriodNotEmptyError extends DomainError {
  readonly code = "BUDGETING.BUDGET_PERIOD_NOT_EMPTY";

  constructor(period: string) {
    super(`El mes ${period} ya tiene presupuestos`);
  }
}

export { BudgetPeriodNotEmptyError };
