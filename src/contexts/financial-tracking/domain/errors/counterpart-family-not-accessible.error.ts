// src/contexts/financial-tracking/domain/errors/counterpart-family-not-accessible.error.ts
import { DomainError } from "../../../../shared-kernel/errors/domain-error.js";

class CounterpartFamilyNotAccessibleError extends DomainError {
  readonly code = "FINANCIAL_TRACKING.COUNTERPART_FAMILY_NOT_ACCESSIBLE";

  constructor() {
    super("No perteneces a la otra familia de la transferencia");
  }
}

export { CounterpartFamilyNotAccessibleError };
