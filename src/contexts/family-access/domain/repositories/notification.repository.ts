// src/contexts/family-access/domain/repositories/notification.repository.ts
import type { Notification } from "../entities/notification.js";
import type { NotificationId } from "../value-objects/notification-id.js";
import type { UserId } from "../value-objects/user-id.js";

interface NotificationRepository {
  save(notification: Notification): Promise<void>;
  findById(id: NotificationId): Promise<Notification | null>;
  // notificaciones del destinatario creadas desde `since` (inclusive), sin orden garantizado
  findByRecipient(recipientId: UserId, since: Date): Promise<Notification[]>;
  markAllAsRead(recipientId: UserId, at: Date): Promise<void>;
}

export type { NotificationRepository };
