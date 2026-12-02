// src/contexts/family-access/domain/entities/notification.ts
import type { FamilyId } from "../value-objects/family-id.js";
import type { InvitationId } from "../value-objects/invitation-id.js";
import { NotificationId } from "../value-objects/notification-id.js";
import type { NotificationType } from "../value-objects/notification-type.js";
import type { UserId } from "../value-objects/user-id.js";

type ResponseNotificationType =
  | NotificationType.InvitationAccepted
  | NotificationType.InvitationDeclined;

interface CreateNotificationProps {
  recipientId: UserId;
  type: ResponseNotificationType;
  familyId: FamilyId;
  invitationId: InvitationId;
  actorId: UserId;
  now?: Date;
}

interface ReconstituteNotificationProps {
  id: NotificationId;
  recipientId: UserId;
  type: ResponseNotificationType;
  familyId: FamilyId;
  invitationId: InvitationId;
  actorId: UserId;
  createdAt: Date;
  readAt: Date | null;
}

// notificación persistida de respuesta a una invitación (aceptada o rechazada).
// INVITATION_RECEIVED no se persiste: se deriva de la invitación pendiente.
class Notification {
  private constructor(
    readonly id: NotificationId,
    readonly recipientId: UserId,
    readonly type: ResponseNotificationType,
    readonly familyId: FamilyId,
    readonly invitationId: InvitationId,
    readonly actorId: UserId,
    readonly createdAt: Date,
    private _readAt: Date | null,
  ) {}

  static create(props: CreateNotificationProps): Notification {
    return new Notification(
      NotificationId.generate(),
      props.recipientId,
      props.type,
      props.familyId,
      props.invitationId,
      props.actorId,
      props.now ?? new Date(),
      null,
    );
  }

  static reconstitute(props: ReconstituteNotificationProps): Notification {
    return new Notification(
      props.id,
      props.recipientId,
      props.type,
      props.familyId,
      props.invitationId,
      props.actorId,
      props.createdAt,
      props.readAt,
    );
  }

  get readAt(): Date | null {
    return this._readAt;
  }

  get isRead(): boolean {
    return this._readAt !== null;
  }

  // idempotente: marcar una ya leída conserva el instante original
  markAsRead(now: Date = new Date()): void {
    if (this._readAt === null) this._readAt = now;
  }
}

export type { CreateNotificationProps, ReconstituteNotificationProps, ResponseNotificationType };
export { Notification };
