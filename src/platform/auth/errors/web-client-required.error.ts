// src/platform/auth/errors/web-client-required.error.ts
import { DomainError } from "../../../shared-kernel/errors/domain-error.js";

class WebClientRequiredError extends DomainError {
  readonly code = "AUTH.WEB_CLIENT_REQUIRED";

  constructor() {
    super("Esta ruta es exclusiva de la web");
  }
}

export { WebClientRequiredError };
