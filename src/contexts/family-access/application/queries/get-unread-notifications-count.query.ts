// src/contexts/family-access/application/queries/get-unread-notifications-count.query.ts
import { EmailAddress } from "../../../../shared-kernel/domain/email-address.js";
import { notificationRetentionCutoff } from "../../domain/policies/notification-policy.js";
import type { UserDirectoryPort } from "../../domain/ports/user-directory.port.js";
import type { FamilyRepository } from "../../domain/repositories/family.repository.js";
import type { InvitationRepository } from "../../domain/repositories/invitation.repository.js";
import type { NotificationRepository } from "../../domain/repositories/notification.repository.js";
import type { UserId } from "../../domain/value-objects/user-id.js";
import { isLivePending } from "./notification-dto.js";

interface UnreadNotificationsCountInput {
  userId: UserId;
}

// BG-02: invitaciones pendientes y vigentes + respuestas sin leer, sin descargar la lista
class GetUnreadNotificationsCountQuery {
  constructor(
    private readonly familyRepository: FamilyRepository,
    private readonly invitationRepository: InvitationRepository,
    private readonly notificationRepository: NotificationRepository,
    private readonly userDirectory: UserDirectoryPort,
  ) {}

  async execute(input: UnreadNotificationsCountInput): Promise<number> {
    const now = new Date();
    const email = await this.userDirectory.findEmailByUserId?.(input.userId);

    let pendingInvitations = 0;
    if (email) {
      const invitations = await this.invitationRepository.findByInvitedEmail(
        EmailAddress.of(email),
      );
      for (const invitation of invitations) {
        if (!isLivePending(invitation, now)) continue;
        if (await this.familyRepository.findById(invitation.familyId)) pendingInvitations++;
      }
    }

    const responses = await this.notificationRepository.findByRecipient(
      input.userId,
      notificationRetentionCutoff(now),
    );
    return pendingInvitations + responses.filter((notification) => !notification.isRead).length;
  }
}

export type { UnreadNotificationsCountInput };
export { GetUnreadNotificationsCountQuery };
