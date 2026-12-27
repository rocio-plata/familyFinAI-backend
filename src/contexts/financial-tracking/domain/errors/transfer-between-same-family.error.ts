// src/contexts/financial-tracking/domain/errors/transfer-between-same-family.error.ts
import { DomainError } from "../../../../shared-kernel/errors/domain-error.js";

class TransferBetweenSameFamilyError extends DomainError {
  readonly code = "FINANCIAL_TRACKING.TRANSFER_BETWEEN_SAME_FAMILY";

  constructor() {
    super("Una transferencia necesita dos familias distintas");
  }
}

export { TransferBetweenSameFamilyError };
