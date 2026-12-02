// src/contexts/family-access/domain/events/invitation-declined.event.ts
import { DomainEvent } from "../../../../shared-kernel/domain/domain-event.js";
import type { FamilyId } from "../value-objects/family-id.js";
import type { InvitationId } from "../value-objects/invitation-id.js";
import type { UserId } from "../value-objects/user-id.js";

class InvitationDeclined extends DomainEvent {
  readonly eventName = "family-access.invitation-declined";

  constructor(
    readonly invitationId: InvitationId,
    readonly familyId: FamilyId,
    readonly declinedBy: UserId,
  ) {
    super();
  }
}

export { InvitationDeclined };
