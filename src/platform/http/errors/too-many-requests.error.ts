// src/platform/http/errors/too-many-requests.error.ts

import { DomainError } from "../../../shared-kernel/errors/domain-error.js";

class TooManyRequestsError extends DomainError {
  readonly code = "HTTP.TOO_MANY_REQUESTS";
  readonly details: { retryAfterSeconds: number };

  constructor(retryAfterMs: number) {
    super("Demasiadas peticiones. Vuelve a intentarlo más tarde.");
    this.details = { retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)) };
  }
}

export { TooManyRequestsError };
