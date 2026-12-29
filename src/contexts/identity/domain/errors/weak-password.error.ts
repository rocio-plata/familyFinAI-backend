// /src/contexts/identity/domain/errors/weak-password.error.ts
import { DomainError } from "../../../../shared-kernel/errors/domain-error.js";

class WeakPasswordError extends DomainError {
  readonly code = "IDENTITY.WEAK_PASSWORD";

  constructor(message = "La contraseña debe tener al menos 8 caracteres") {
    super(message);
  }
}

// mismo código que WeakPasswordError: la app publicada ya sabe mostrarlo
class CommonPasswordError extends WeakPasswordError {
  constructor() {
    super("La contraseña es demasiado común; elige otra");
  }
}

export { CommonPasswordError, WeakPasswordError };
