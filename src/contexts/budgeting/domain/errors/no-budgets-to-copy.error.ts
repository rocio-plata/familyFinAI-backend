// src/contexts/budgeting/domain/errors/no-budgets-to-copy.error.ts
import { DomainError } from "../../../../shared-kernel/errors/domain-error.js";

class NoBudgetsToCopyError extends DomainError {
  readonly code = "BUDGETING.NO_BUDGETS_TO_COPY";

  constructor(period: string) {
    super(`El mes ${period} no tiene presupuestos para copiar`);
  }
}

export { NoBudgetsToCopyError };
