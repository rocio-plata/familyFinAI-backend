// src/contexts/family-access/application/queries/notification-dto.ts
import type { Invitation } from "../../domain/entities/invitation.js";
import { InvitationStatus } from "../../domain/value-objects/invitation-status.js";

type NotificationInvitationStatus = "PENDING" | "ACCEPTED" | "DECLINED" | "REVOKED" | "EXPIRED";

interface NotificationDTO {
  id: string;
  type: string;
  createdAt: Date;
  isRead: boolean;
  family: { id: string; name: string };
  actor: { displayName: string | null };
  // solo en INVITATION_RECEIVED
  invitation?: {
    id: string;
    role: "OWNER" | "MEMBER";
    status: NotificationInvitationStatus;
    expiresAt: Date;
  };
}

// una pendiente vencida se informa como EXPIRED aunque aún figure PENDING en el almacenamiento
function effectiveInvitationStatus(
  invitation: Invitation,
  now: Date,
): NotificationInvitationStatus {
  if (invitation.status === InvitationStatus.Pending && invitation.expiresAt < now) {
    return "EXPIRED";
  }
  return invitation.status as NotificationInvitationStatus;
}

// RF-05: cuenta como no leída solo mientras está pendiente y vigente
function isLivePending(invitation: Invitation, now: Date): boolean {
  return effectiveInvitationStatus(invitation, now) === "PENDING";
}

export type { NotificationDTO, NotificationInvitationStatus };
export { effectiveInvitationStatus, isLivePending };
