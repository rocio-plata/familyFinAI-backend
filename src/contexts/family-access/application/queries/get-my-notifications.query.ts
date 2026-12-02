// src/contexts/family-access/application/queries/get-my-notifications.query.ts
import { EmailAddress } from "../../../../shared-kernel/domain/email-address.js";
import {
  DEFAULT_NOTIFICATIONS_PAGE_SIZE,
  MAX_NOTIFICATIONS_PAGE_SIZE,
  notificationRetentionCutoff,
} from "../../domain/policies/notification-policy.js";
import type { UserDirectoryPort } from "../../domain/ports/user-directory.port.js";
import type { FamilyRepository } from "../../domain/repositories/family.repository.js";
import type { InvitationRepository } from "../../domain/repositories/invitation.repository.js";
import type { NotificationRepository } from "../../domain/repositories/notification.repository.js";
import type { FamilyId } from "../../domain/value-objects/family-id.js";
import { NotificationType } from "../../domain/value-objects/notification-type.js";
import type { UserId } from "../../domain/value-objects/user-id.js";
import {
  effectiveInvitationStatus,
  isLivePending,
  type NotificationDTO,
} from "./notification-dto.js";

interface GetMyNotificationsInput {
  userId: UserId;
  limit?: number;
  offset?: number;
}

interface NotificationsPage {
  items: NotificationDTO[];
  total: number;
  limit: number;
  offset: number;
}

// BG-01 / BG-05: INVITATION_RECEIVED se deriva de las invitaciones dirigidas al correo del usuario
// (así aparece aunque la cuenta se haya creado después); las respuestas son notificaciones guardadas.
class GetMyNotificationsQuery {
  constructor(
    private readonly familyRepository: FamilyRepository,
    private readonly invitationRepository: InvitationRepository,
    private readonly notificationRepository: NotificationRepository,
    private readonly userDirectory: UserDirectoryPort,
  ) {}

  async execute(input: GetMyNotificationsInput): Promise<NotificationsPage> {
    const limit = Math.min(
      Math.max(input.limit ?? DEFAULT_NOTIFICATIONS_PAGE_SIZE, 1),
      MAX_NOTIFICATIONS_PAGE_SIZE,
    );
    const offset = Math.max(input.offset ?? 0, 0);
    const now = new Date();
    const cutoff = notificationRetentionCutoff(now);

    const email = await this.userDirectory.findEmailByUserId?.(input.userId);
    const invitations = email
      ? (await this.invitationRepository.findByInvitedEmail(EmailAddress.of(email))).filter(
          (invitation) => isLivePending(invitation, now) || invitation.createdAt >= cutoff,
        )
      : [];
    const responses = await this.notificationRepository.findByRecipient(input.userId, cutoff);

    const actorIds = [...invitations.map((i) => i.invitedBy), ...responses.map((n) => n.actorId)];
    const profiles = this.userDirectory.findProfilesByIds
      ? await this.userDirectory.findProfilesByIds(actorIds)
      : [];
    const displayNameById = new Map(profiles.map((p) => [p.userId.toString(), p.displayName]));
    const familyNames = new Map<string, string | null>();
    const familyName = async (familyId: FamilyId): Promise<string | null> => {
      const key = familyId.toString();
      if (!familyNames.has(key)) {
        familyNames.set(
          key,
          (await this.familyRepository.findById(familyId))?.name.toString() ?? null,
        );
      }
      return familyNames.get(key) ?? null;
    };

    const all: NotificationDTO[] = [];
    for (const invitation of invitations) {
      const name = await familyName(invitation.familyId);
      if (name === null) continue;
      all.push({
        id: invitation.id.toString(),
        type: NotificationType.InvitationReceived,
        createdAt: invitation.createdAt,
        isRead: !isLivePending(invitation, now),
        family: { id: invitation.familyId.toString(), name },
        actor: { displayName: displayNameById.get(invitation.invitedBy.toString()) ?? null },
        invitation: {
          id: invitation.id.toString(),
          role: invitation.role.isOwner() ? "OWNER" : "MEMBER",
          status: effectiveInvitationStatus(invitation, now),
          expiresAt: invitation.expiresAt,
        },
      });
    }
    for (const notification of responses) {
      const name = await familyName(notification.familyId);
      if (name === null) continue;
      all.push({
        id: notification.id.toString(),
        type: notification.type,
        createdAt: notification.createdAt,
        isRead: notification.isRead,
        family: { id: notification.familyId.toString(), name },
        actor: { displayName: displayNameById.get(notification.actorId.toString()) ?? null },
      });
    }

    all.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return { items: all.slice(offset, offset + limit), total: all.length, limit, offset };
  }
}

export type { GetMyNotificationsInput, NotificationsPage };
export { GetMyNotificationsQuery };
