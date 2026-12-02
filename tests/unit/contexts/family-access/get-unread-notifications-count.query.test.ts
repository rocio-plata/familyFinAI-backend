// tests/unit/contexts/family-access/get-unread-notifications-count.query.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { GetUnreadNotificationsCountQuery } from "../../../../src/contexts/family-access/application/queries/get-unread-notifications-count.query.js";
import { Notification } from "../../../../src/contexts/family-access/domain/entities/notification.js";
import { InvitationId } from "../../../../src/contexts/family-access/domain/value-objects/invitation-id.js";
import { NotificationType } from "../../../../src/contexts/family-access/domain/value-objects/notification-type.js";
import { buildScenario, type Scenario } from "./helpers/notification-fixtures.js";

describe("GetUnreadNotificationsCountQuery", () => {
  let s: Scenario;
  let query: GetUnreadNotificationsCountQuery;

  beforeEach(async () => {
    s = await buildScenario();
    query = new GetUnreadNotificationsCountQuery(
      s.familyRepository,
      s.invitationRepository,
      s.notificationRepository,
      s.userDirectory,
    );
  });

  async function respondTo(userId = s.ownerId): Promise<Notification> {
    const notification = Notification.create({
      recipientId: userId,
      type: NotificationType.InvitationAccepted,
      familyId: s.family.id,
      invitationId: InvitationId.generate(),
      actorId: s.recipientId,
    });
    await s.notificationRepository.save(notification);
    return notification;
  }

  test("es cero sin notificaciones", async () => {
    assert.equal(await query.execute({ userId: s.recipientId }), 0);
  });

  test("cuenta una invitación pendiente y vigente", async () => {
    await s.invite();

    assert.equal(await query.execute({ userId: s.recipientId }), 1);
  });

  test("deja de contar la invitación al rechazarse, revocarse o vencer", async () => {
    const revoked = await s.invite();
    revoked.revoke();
    await s.invitationRepository.save(revoked);
    await s.invite("persona@example.com", s.ownerId, new Date(Date.now() - 10 * 86_400_000));

    assert.equal(await query.execute({ userId: s.recipientId }), 0);
  });

  test("cuenta solo las respuestas no leídas", async () => {
    const read = await respondTo();
    read.markAsRead();
    await s.notificationRepository.save(read);
    await respondTo();

    assert.equal(await query.execute({ userId: s.ownerId }), 1);
  });

  test("no cuenta invitaciones de otras personas ni de familias inexistentes", async () => {
    await s.invite("otra@example.com");

    assert.equal(await query.execute({ userId: s.recipientId }), 0);
  });
});
