// src/contexts/family-access/domain/errors/deletion-name-mismatch.error.ts
import { DomainError } from "../../../../shared-kernel/errors/domain-error.js";

class DeletionNameMismatchError extends DomainError {
  readonly code = "FAMILY_ACCESS.DELETION_NAME_MISMATCH";

  constructor() {
    super("El nombre escrito no coincide con el de la familia");
  }
}

export { DeletionNameMismatchError };
