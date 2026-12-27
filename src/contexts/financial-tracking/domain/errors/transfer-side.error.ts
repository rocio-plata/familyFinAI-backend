// src/contexts/financial-tracking/domain/errors/transfer-side.error.ts
import { DomainError } from "../../../../shared-kernel/errors/domain-error.js";

/** `OWN`: la familia desde la que se registra; `COUNTERPART`: la otra. */
type TransferSide = "OWN" | "COUNTERPART";

/** Error de una de las dos partes: conserva el código original e indica de qué familia es. */
class TransferSideError extends DomainError {
  readonly code: string;

  constructor(
    readonly side: TransferSide,
    cause: DomainError,
  ) {
    super(cause.message);
    this.code = cause.code;
  }

  get details(): { side: TransferSide } {
    return { side: this.side };
  }
}

export type { TransferSide };
export { TransferSideError };
