// tests/unit/contexts/family-access/create-invitation-response-notification.handler.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { CreateInvitationResponseNotificationHandler } from "../../../../src/contexts/family-access/application/event-handlers/create-invitation-response-notification.handler.js";
import { InvitationAccepted } from "../../../../src/contexts/family-access/domain/events/invitation-accepted.event.js";
import { InvitationDeclined } from "../../../../src/contexts/family-access/domain/events/invitation-declined.event.js";
import { InvitationId } from "../../../../src/contexts/family-access/domain/value-objects/invitation-id.js";
import { NotificationType } from "../../../../src/contexts/family-access/domain/value-objects/notification-type.js";
import { Role } from "../../../../src/contexts/family-access/domain/value-objects/role.js";
import { UserId } from "../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { buildScenario, type Scenario } from "./helpers/notification-fixtures.js";

describe("CreateInvitationResponseNotificationHandler", () => {
  let s: Scenario;
  let handler: CreateInvitationResponseNotificationHandler;
  const since = new Date(0);

  beforeEach(async () => {
    s = await buildScenario();
    handler = new CreateInvitationResponseNotificationHandler(
      s.invitationRepository,
      s.familyRepository,
      s.notificationRepository,
    );
  });

  test("al aceptarse crea INVITATION_ACCEPTED solo para quien creó la invitación", async () => {
    const invitation = await s.invite();

    await handler.handleAccepted(
      new InvitationAccepted(invitation.id, s.family.id, s.recipientId, Role.member()),
    );

    const forInviter = await s.notificationRepository.findByRecipient(s.ownerId, since);
    assert.equal(forInviter.length, 1);
    assert.equal(forInviter[0]?.type, NotificationType.InvitationAccepted);
    assert.ok(forInviter[0]?.actorId.equals(s.recipientId));
    assert.ok(forInviter[0]?.invitationId.equals(invitation.id));
    assert.equal((await s.notificationRepository.findByRecipient(s.recipientId, since)).length, 0);
  });

  test("al rechazarse crea INVITATION_DECLINED para quien creó la invitación", async () => {
    const invitation = await s.invite();

    await handler.handleDeclined(new InvitationDeclined(invitation.id, s.family.id, s.recipientId));

    const [notification] = await s.notificationRepository.findByRecipient(s.ownerId, since);
    assert.equal(notification?.type, NotificationType.InvitationDeclined);
    assert.equal(notification?.isRead, false);
  });

  test("no notifica a otros Propietarios de la familia", async () => {
    const otherOwner = UserId.generate();
    s.family.addMemberFromInvitationData(otherOwner, Role.owner());
    await s.familyRepository.save(s.family);
    const invitation = await s.invite();

    await handler.handleDeclined(new InvitationDeclined(invitation.id, s.family.id, s.recipientId));

    assert.equal((await s.notificationRepository.findByRecipient(otherOwner, since)).length, 0);
  });

  test("no crea nada si quien invitó ya no es miembro de la familia", async () => {
    const departed = UserId.generate();
    const invitation = await s.invite("persona@example.com", departed);

    await handler.handleAccepted(
      new InvitationAccepted(invitation.id, s.family.id, s.recipientId, Role.member()),
    );

    assert.equal((await s.notificationRepository.findByRecipient(departed, since)).length, 0);
  });

  test("ignora un evento cuya invitación ya no existe", async () => {
    const missing = new InvitationDeclined(InvitationId.generate(), s.family.id, s.recipientId);

    await assert.doesNotReject(handler.handleDeclined(missing));
    assert.equal((await s.notificationRepository.findByRecipient(s.ownerId, since)).length, 0);
  });
});
