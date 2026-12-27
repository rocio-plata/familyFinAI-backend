// src/contexts/ai-assistance/domain/errors/transfer-from-receipt.error.ts
import { DomainError } from "../../../../shared-kernel/errors/domain-error.js";

class TransferFromReceiptError extends DomainError {
  readonly code = "AI_ASSISTANCE.TRANSFER_FROM_RECEIPT";

  constructor() {
    super("La sugerencia de un recibo no se puede confirmar como transferencia");
  }
}

export { TransferFromReceiptError };
