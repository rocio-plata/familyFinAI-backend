// tests/unit/contexts/family-access/mark-notifications-read.usecase.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { MarkAllNotificationsReadUseCase } from "../../../../src/contexts/family-access/application/commands/mark-all-notifications-read.usecase.js";
import { MarkNotificationReadUseCase } from "../../../../src/contexts/family-access/application/commands/mark-notification-read.usecase.js";
import { Notification } from "../../../../src/contexts/family-access/domain/entities/notification.js";
import { NotificationNotFoundError } from "../../../../src/contexts/family-access/domain/errors/notification-not-found.error.js";
import { InvitationId } from "../../../../src/contexts/family-access/domain/value-objects/invitation-id.js";
import { NotificationId } from "../../../../src/contexts/family-access/domain/value-objects/notification-id.js";
import { NotificationType } from "../../../../src/contexts/family-access/domain/value-objects/notification-type.js";
import type { UserId } from "../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { buildScenario, type Scenario } from "./helpers/notification-fixtures.js";

describe("Marcar notificaciones como leídas", () => {
  let s: Scenario;
  let markOne: MarkNotificationReadUseCase;
  let markAll: MarkAllNotificationsReadUseCase;

  beforeEach(async () => {
    s = await buildScenario();
    markOne = new MarkNotificationReadUseCase(
      s.notificationRepository,
      s.invitationRepository,
      s.userDirectory,
    );
    markAll = new MarkAllNotificationsReadUseCase(s.notificationRepository);
  });

  async function response(recipientId: UserId): Promise<Notification> {
    const notification = Notification.create({
      recipientId,
      type: NotificationType.InvitationDeclined,
      familyId: s.family.id,
      invitationId: InvitationId.generate(),
      actorId: s.recipientId,
    });
    await s.notificationRepository.save(notification);
    return notification;
  }

  test("marca como leída una notificación propia", async () => {
    const notification = await response(s.ownerId);

    await markOne.execute({ userId: s.ownerId, notificationId: notification.id });

    assert.equal((await s.notificationRepository.findById(notification.id))?.isRead, true);
  });

  test("es idempotente", async () => {
    const notification = await response(s.ownerId);

    await markOne.execute({ userId: s.ownerId, notificationId: notification.id });
    const firstReadAt = (await s.notificationRepository.findById(notification.id))?.readAt;
    await markOne.execute({ userId: s.ownerId, notificationId: notification.id });

    assert.deepEqual(
      (await s.notificationRepository.findById(notification.id))?.readAt,
      firstReadAt,
    );
  });

  test("responde no encontrada si no existe", async () => {
    await assert.rejects(
      markOne.execute({ userId: s.ownerId, notificationId: NotificationId.generate() }),
      NotificationNotFoundError,
    );
  });

  test("responde no encontrada si es de otro usuario y no la modifica", async () => {
    const notification = await response(s.ownerId);

    await assert.rejects(
      markOne.execute({ userId: s.recipientId, notificationId: notification.id }),
      NotificationNotFoundError,
    );
    assert.equal((await s.notificationRepository.findById(notification.id))?.isRead, false);
  });

  test("marcar una INVITATION_RECEIVED propia no falla ni la marca como leída", async () => {
    const invitation = await s.invite();

    await markOne.execute({
      userId: s.recipientId,
      notificationId: NotificationId.of(invitation.id.toString()),
    });

    assert.equal((await s.invitationRepository.findById(invitation.id))?.status, "PENDING");
  });

  test("una INVITATION_RECEIVED de otra persona se trata como inexistente", async () => {
    const invitation = await s.invite("otra@example.com");

    await assert.rejects(
      markOne.execute({
        userId: s.recipientId,
        notificationId: NotificationId.of(invitation.id.toString()),
      }),
      NotificationNotFoundError,
    );
  });

  test("marcar todas afecta solo a las del usuario autenticado", async () => {
    const mine = await response(s.ownerId);
    const theirs = await response(s.recipientId);

    await markAll.execute({ userId: s.ownerId });
    await markAll.execute({ userId: s.ownerId });

    assert.equal((await s.notificationRepository.findById(mine.id))?.isRead, true);
    assert.equal((await s.notificationRepository.findById(theirs.id))?.isRead, false);
  });

  test("marcar todas no altera las invitaciones pendientes", async () => {
    const invitation = await s.invite();

    await markAll.execute({ userId: s.recipientId });

    assert.equal((await s.invitationRepository.findById(invitation.id))?.status, "PENDING");
  });
});
