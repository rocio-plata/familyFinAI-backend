// src/contexts/family-access/application/event-handlers/create-invitation-response-notification.handler.ts
import { Notification } from "../../domain/entities/notification.js";
import type { InvitationAccepted } from "../../domain/events/invitation-accepted.event.js";
import type { InvitationDeclined } from "../../domain/events/invitation-declined.event.js";
import type { FamilyRepository } from "../../domain/repositories/family.repository.js";
import type { InvitationRepository } from "../../domain/repositories/invitation.repository.js";
import type { NotificationRepository } from "../../domain/repositories/notification.repository.js";
import type { InvitationId } from "../../domain/value-objects/invitation-id.js";
import { NotificationType } from "../../domain/value-objects/notification-type.js";
import type { UserId } from "../../domain/value-objects/user-id.js";

// BG-04: al responderse una invitación, avisa solo a quien la creó (no a los demás Propietarios).
// Si esa persona ya no es miembro de la familia no se crea nada.
class CreateInvitationResponseNotificationHandler {
  constructor(
    private readonly invitationRepository: InvitationRepository,
    private readonly familyRepository: FamilyRepository,
    private readonly notificationRepository: NotificationRepository,
  ) {}

  async handleAccepted(event: InvitationAccepted): Promise<void> {
    await this.notifyInviter(
      event.invitationId,
      event.acceptedBy,
      NotificationType.InvitationAccepted,
    );
  }

  async handleDeclined(event: InvitationDeclined): Promise<void> {
    await this.notifyInviter(
      event.invitationId,
      event.declinedBy,
      NotificationType.InvitationDeclined,
    );
  }

  private async notifyInviter(
    invitationId: InvitationId,
    actorId: UserId,
    type: NotificationType.InvitationAccepted | NotificationType.InvitationDeclined,
  ): Promise<void> {
    const invitation = await this.invitationRepository.findById(invitationId);
    if (!invitation) return;

    const family = await this.familyRepository.findById(invitation.familyId);
    if (!family?.findMembership(invitation.invitedBy)) return;

    await this.notificationRepository.save(
      Notification.create({
        recipientId: invitation.invitedBy,
        type,
        familyId: invitation.familyId,
        invitationId: invitation.id,
        actorId,
      }),
    );
  }
}

export { CreateInvitationResponseNotificationHandler };
