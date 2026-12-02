// src/contexts/family-access/application/commands/mark-notification-read.usecase.ts
import { EmailAddress } from "../../../../shared-kernel/domain/email-address.js";
import { NotificationNotFoundError } from "../../domain/errors/notification-not-found.error.js";
import type { UserDirectoryPort } from "../../domain/ports/user-directory.port.js";
import type { InvitationRepository } from "../../domain/repositories/invitation.repository.js";
import type { NotificationRepository } from "../../domain/repositories/notification.repository.js";
import { InvitationId } from "../../domain/value-objects/invitation-id.js";
import type { NotificationId } from "../../domain/value-objects/notification-id.js";
import type { UserId } from "../../domain/value-objects/user-id.js";

interface MarkNotificationReadCommand {
  userId: UserId;
  notificationId: NotificationId;
}

// BG-03: idempotente y solo sobre notificaciones propias. Una INVITATION_RECEIVED (cuyo id es el
// de la invitación) se acepta pero no cambia nada: solo deja de ser no leída al responderse (RF-05).
class MarkNotificationReadUseCase {
  constructor(
    private readonly notificationRepository: NotificationRepository,
    private readonly invitationRepository: InvitationRepository,
    private readonly userDirectory: UserDirectoryPort,
  ) {}

  async execute(command: MarkNotificationReadCommand): Promise<void> {
    const notification = await this.notificationRepository.findById(command.notificationId);
    if (notification) {
      if (!notification.recipientId.equals(command.userId)) {
        throw new NotificationNotFoundError(command.notificationId);
      }
      notification.markAsRead();
      await this.notificationRepository.save(notification);
      return;
    }

    if (await this.isOwnReceivedInvitation(command)) return;
    throw new NotificationNotFoundError(command.notificationId);
  }

  private async isOwnReceivedInvitation(command: MarkNotificationReadCommand): Promise<boolean> {
    const invitation = await this.invitationRepository.findById(
      InvitationId.of(command.notificationId.toString()),
    );
    if (!invitation) return false;
    const email = await this.userDirectory.findEmailByUserId?.(command.userId);
    return Boolean(email && invitation.invitedEmail.equals(EmailAddress.of(email)));
  }
}

export type { MarkNotificationReadCommand };
export { MarkNotificationReadUseCase };
