// src/contexts/family-access/domain/errors/invalid-notification-id.error.ts
import { DomainError } from "../../../../shared-kernel/errors/domain-error.js";

class InvalidNotificationIdError extends DomainError {
  readonly code = "FAMILY_ACCESS.INVALID_NOTIFICATION_ID";

  constructor(value: string) {
    super(`'${value}' no es un identificador de notificación válido`);
  }
}

export { InvalidNotificationIdError };
