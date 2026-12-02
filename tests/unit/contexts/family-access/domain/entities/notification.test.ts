// tests/unit/contexts/family-access/domain/entities/notification.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { Notification } from "../../../../../../src/contexts/family-access/domain/entities/notification.js";
import { FamilyId } from "../../../../../../src/contexts/family-access/domain/value-objects/family-id.js";
import { InvitationId } from "../../../../../../src/contexts/family-access/domain/value-objects/invitation-id.js";
import { NotificationId } from "../../../../../../src/contexts/family-access/domain/value-objects/notification-id.js";
import { NotificationType } from "../../../../../../src/contexts/family-access/domain/value-objects/notification-type.js";
import { UserId } from "../../../../../../src/contexts/family-access/domain/value-objects/user-id.js";

function buildNotification(now = new Date("2026-12-01T10:00:00Z")): Notification {
  return Notification.create({
    recipientId: UserId.generate(),
    type: NotificationType.InvitationAccepted,
    familyId: FamilyId.generate(),
    invitationId: InvitationId.generate(),
    actorId: UserId.generate(),
    now,
  });
}

describe("Notification", () => {
  test("se crea sin leer y con el instante de creación indicado", () => {
    const now = new Date("2026-12-01T10:00:00Z");
    const notification = buildNotification(now);

    assert.equal(notification.isRead, false);
    assert.equal(notification.readAt, null);
    assert.deepEqual(notification.createdAt, now);
  });

  test("markAsRead la marca como leída", () => {
    const notification = buildNotification();
    const at = new Date("2026-12-02T08:00:00Z");

    notification.markAsRead(at);

    assert.equal(notification.isRead, true);
    assert.deepEqual(notification.readAt, at);
  });

  test("markAsRead es idempotente y conserva el primer instante", () => {
    const notification = buildNotification();
    const first = new Date("2026-12-02T08:00:00Z");

    notification.markAsRead(first);
    notification.markAsRead(new Date("2026-12-03T08:00:00Z"));

    assert.deepEqual(notification.readAt, first);
  });
});

describe("NotificationId", () => {
  test("rechaza un identificador que no es UUID", () => {
    assert.throws(() => NotificationId.of("abc"), {
      code: "FAMILY_ACCESS.INVALID_NOTIFICATION_ID",
    });
  });

  test("acepta un UUID válido", () => {
    const id = NotificationId.generate();
    assert.ok(NotificationId.of(id.toString()).equals(id));
  });
});
