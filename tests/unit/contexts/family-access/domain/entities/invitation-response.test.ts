// tests/unit/contexts/family-access/domain/entities/invitation-response.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { Invitation } from "../../../../../../src/contexts/family-access/domain/entities/invitation.js";
import type { InvitationDeclined } from "../../../../../../src/contexts/family-access/domain/events/invitation-declined.event.js";
import { FamilyId } from "../../../../../../src/contexts/family-access/domain/value-objects/family-id.js";
import { InvitationStatus } from "../../../../../../src/contexts/family-access/domain/value-objects/invitation-status.js";
import { Role } from "../../../../../../src/contexts/family-access/domain/value-objects/role.js";
import { UserId } from "../../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { EmailAddress } from "../../../../../../src/shared-kernel/domain/email-address.js";

const email = EmailAddress.of("invitada@example.com");

function pendingInvitation(): Invitation {
  const invitation = Invitation.create(
    FamilyId.generate(),
    email,
    Role.member(),
    UserId.generate(),
  );
  invitation.pullDomainEvents();
  return invitation;
}

describe("Invitation — notificaciones", () => {
  test("registra su instante de creación siete días antes de vencer", () => {
    const invitation = pendingInvitation();
    const diffDays = (invitation.expiresAt.getTime() - invitation.createdAt.getTime()) / 86_400_000;

    assert.ok(Math.abs(diffDays - 7) < 0.05);
  });

  test("reconstituir sin createdAt lo deriva del vencimiento", () => {
    const expiresAt = new Date("2026-12-08T12:00:00Z");
    const invitation = Invitation.reconstitute({
      id: pendingInvitation().id.toString(),
      familyId: FamilyId.generate().toString(),
      invitedEmail: "x@example.com",
      role: "MEMBER",
      status: InvitationStatus.Pending,
      expiresAt,
      invitedUserId: null,
      invitedBy: UserId.generate().toString(),
    });

    assert.deepEqual(invitation.createdAt, new Date("2026-12-01T12:00:00Z"));
  });

  test("reconstituir respeta el createdAt recibido", () => {
    const createdAt = new Date("2026-11-20T09:00:00Z");
    const invitation = Invitation.reconstitute({
      id: pendingInvitation().id.toString(),
      familyId: FamilyId.generate().toString(),
      invitedEmail: "x@example.com",
      role: "MEMBER",
      status: InvitationStatus.Pending,
      expiresAt: new Date("2026-11-27T09:00:00Z"),
      invitedUserId: null,
      invitedBy: UserId.generate().toString(),
      createdAt,
    });

    assert.deepEqual(invitation.createdAt, createdAt);
  });

  test("decline publica InvitationDeclined con quién rechazó", () => {
    const invitation = pendingInvitation();
    const declinedBy = UserId.generate();

    invitation.decline(email, declinedBy);

    const events = invitation.pullDomainEvents();
    assert.equal(events.length, 1);
    const event = events[0] as InvitationDeclined;
    assert.equal(event.eventName, "family-access.invitation-declined");
    assert.ok(event.invitationId.equals(invitation.id));
    assert.ok(event.familyId.equals(invitation.familyId));
    assert.ok(event.declinedBy.equals(declinedBy));
  });
});
