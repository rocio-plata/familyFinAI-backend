// src/contexts/financial-tracking/domain/errors/transfer-already-exists.error.ts
import { DomainError } from "../../../../shared-kernel/errors/domain-error.js";

class TransferAlreadyExistsError extends DomainError {
  readonly code = "FINANCIAL_TRACKING.TRANSFER_ALREADY_EXISTS";

  constructor(transferId: string) {
    super(`La transferencia ${transferId} ya está registrada con otros datos`);
  }
}

export { TransferAlreadyExistsError };
