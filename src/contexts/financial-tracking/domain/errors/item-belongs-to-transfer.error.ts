// src/contexts/financial-tracking/domain/errors/item-belongs-to-transfer.error.ts
import { DomainError } from "../../../../shared-kernel/errors/domain-error.js";

class ItemBelongsToTransferError extends DomainError {
  readonly code = "FINANCIAL_TRACKING.ITEM_BELONGS_TO_TRANSFER";

  constructor(itemId: string) {
    super(
      `El movimiento ${itemId} es parte de una transferencia y no puede cambiarse por separado`,
    );
  }
}

export { ItemBelongsToTransferError };
