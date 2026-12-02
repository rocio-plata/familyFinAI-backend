// src/contexts/family-access/domain/errors/notification-not-found.error.ts
import { DomainError } from "../../../../shared-kernel/errors/domain-error.js";

class NotificationNotFoundError extends DomainError {
  readonly code = "FAMILY_ACCESS.NOTIFICATION_NOT_FOUND";

  constructor(notificationId: unknown) {
    super(`No se encontró la notificación '${notificationId}'`);
  }
}

export { NotificationNotFoundError };
