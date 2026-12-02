// src/contexts/family-access/infrastructure/persistence/drizzle-notification.repository.ts
import { and, eq, gte, isNull } from "drizzle-orm";
import { db } from "../../../../platform/db/connection.js";
import { Notification } from "../../domain/entities/notification.js";
import type { NotificationRepository } from "../../domain/repositories/notification.repository.js";
import { FamilyId } from "../../domain/value-objects/family-id.js";
import { InvitationId } from "../../domain/value-objects/invitation-id.js";
import { NotificationId } from "../../domain/value-objects/notification-id.js";
import type { NotificationType } from "../../domain/value-objects/notification-type.js";
import { UserId } from "../../domain/value-objects/user-id.js";
import { notifications } from "./schema.js";

type NotificationRow = typeof notifications.$inferSelect;

class DrizzleNotificationRepository implements NotificationRepository {
  async save(notification: Notification): Promise<void> {
    await db
      .insert(notifications)
      .values({
        id: notification.id.toString(),
        recipientUserId: notification.recipientId.toString(),
        type: notification.type,
        familyId: notification.familyId.toString(),
        invitationId: notification.invitationId.toString(),
        actorUserId: notification.actorId.toString(),
        createdAt: notification.createdAt,
        readAt: notification.readAt,
      })
      .onConflictDoUpdate({ target: notifications.id, set: { readAt: notification.readAt } });
  }

  async findById(id: NotificationId): Promise<Notification | null> {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.id, id.toString()))
      .limit(1);
    const row = rows[0];
    return row ? this.toDomain(row) : null;
  }

  async findByRecipient(recipientId: UserId, since: Date): Promise<Notification[]> {
    const rows = await db
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.recipientUserId, recipientId.toString()),
          gte(notifications.createdAt, since),
        ),
      );
    return rows.map((row) => this.toDomain(row));
  }

  async markAllAsRead(recipientId: UserId, at: Date): Promise<void> {
    await db
      .update(notifications)
      .set({ readAt: at })
      .where(
        and(
          eq(notifications.recipientUserId, recipientId.toString()),
          isNull(notifications.readAt),
        ),
      );
  }

  private toDomain(row: NotificationRow): Notification {
    return Notification.reconstitute({
      id: NotificationId.of(row.id),
      recipientId: UserId.of(row.recipientUserId),
      type: row.type as NotificationType.InvitationAccepted | NotificationType.InvitationDeclined,
      familyId: FamilyId.of(row.familyId),
      invitationId: InvitationId.of(row.invitationId),
      actorId: UserId.of(row.actorUserId),
      createdAt: row.createdAt,
      readAt: row.readAt,
    });
  }
}

export { DrizzleNotificationRepository };
