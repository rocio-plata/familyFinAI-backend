// src/contexts/ai-assistance/domain/errors/ai-provider-unavailable.error.ts
import { DomainError } from "../../../../shared-kernel/errors/domain-error.js";

class AIProviderUnavailableError extends DomainError {
  readonly code = "AI_ASSISTANCE.PROVIDER_UNAVAILABLE";

  /** `cause` explica el fallo en el log; nunca llega al cliente. */
  constructor(cause?: unknown) {
    super("El proveedor de IA no esta disponible");
    if (cause !== undefined) this.cause = cause;
  }
}

export { AIProviderUnavailableError };
