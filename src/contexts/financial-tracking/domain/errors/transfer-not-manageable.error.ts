// src/contexts/financial-tracking/domain/errors/transfer-not-manageable.error.ts
import { DomainError } from "../../../../shared-kernel/errors/domain-error.js";

class TransferNotManageableError extends DomainError {
  readonly code = "FINANCIAL_TRACKING.TRANSFER_NOT_MANAGEABLE";

  constructor() {
    super("Solo quien pertenece a las dos familias puede gestionar la transferencia");
  }
}

export { TransferNotManageableError };
