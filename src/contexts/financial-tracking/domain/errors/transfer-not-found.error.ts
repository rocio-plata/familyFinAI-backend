// src/contexts/financial-tracking/domain/errors/transfer-not-found.error.ts
import { DomainError } from "../../../../shared-kernel/errors/domain-error.js";

class TransferNotFoundError extends DomainError {
  readonly code = "FINANCIAL_TRACKING.TRANSFER_NOT_FOUND";

  constructor(transferId: string) {
    super(`La transferencia con id ${transferId} no existe`);
  }
}

export { TransferNotFoundError };
