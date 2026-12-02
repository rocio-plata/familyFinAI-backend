// tests/unit/contexts/family-access/doubles/in-memory-notification.repository.ts
import type { Notification } from "../../../../../src/contexts/family-access/domain/entities/notification.js";
import type { NotificationRepository } from "../../../../../src/contexts/family-access/domain/repositories/notification.repository.js";
import type { NotificationId } from "../../../../../src/contexts/family-access/domain/value-objects/notification-id.js";
import type { UserId } from "../../../../../src/contexts/family-access/domain/value-objects/user-id.js";

class InMemoryNotificationRepository implements NotificationRepository {
  private readonly notifications = new Map<string, Notification>();

  async save(notification: Notification): Promise<void> {
    this.notifications.set(notification.id.toString(), notification);
  }

  async findById(id: NotificationId): Promise<Notification | null> {
    return this.notifications.get(id.toString()) ?? null;
  }

  async findByRecipient(recipientId: UserId, since: Date): Promise<Notification[]> {
    return [...this.notifications.values()].filter(
      (notification) =>
        notification.recipientId.equals(recipientId) && notification.createdAt >= since,
    );
  }

  async markAllAsRead(recipientId: UserId, at: Date): Promise<void> {
    for (const notification of this.notifications.values()) {
      if (notification.recipientId.equals(recipientId)) notification.markAsRead(at);
    }
  }
}

export { InMemoryNotificationRepository };
