// src/contexts/financial-tracking/domain/errors/transfer-category-type-mismatch.error.ts
import { DomainError } from "../../../../shared-kernel/errors/domain-error.js";

class TransferCategoryTypeMismatchError extends DomainError {
  readonly code = "FINANCIAL_TRACKING.TRANSFER_CATEGORY_TYPE_MISMATCH";

  constructor(categoryId: string, expectedType: string) {
    super(`La categoría ${categoryId} debe ser de tipo ${expectedType} en esta transferencia`);
  }
}

export { TransferCategoryTypeMismatchError };
