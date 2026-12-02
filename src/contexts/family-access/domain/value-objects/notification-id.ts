// src/contexts/family-access/domain/value-objects/notification-id.ts
import { randomUUID } from "node:crypto";
import { isValidUUID } from "../../../../shared-kernel/domain/uuid.js";
import { InvalidNotificationIdError } from "../errors/invalid-notification-id.error.js";

class NotificationId {
  private constructor(private readonly value: string) {}

  static generate(): NotificationId {
    return new NotificationId(randomUUID());
  }

  static of(value: string): NotificationId {
    if (!isValidUUID(value)) throw new InvalidNotificationIdError(value);
    return new NotificationId(value);
  }

  toString(): string {
    return this.value;
  }

  equals(other: NotificationId): boolean {
    return this.value === other.value;
  }
}

export { NotificationId };
