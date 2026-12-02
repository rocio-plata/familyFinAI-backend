// tests/integration/contexts/family-access/infrastructure/persistence/notification.repository.test.ts
import assert from "node:assert/strict";
import { after, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { Family } from "../../../../../../src/contexts/family-access/domain/entities/family.js";
import { Notification } from "../../../../../../src/contexts/family-access/domain/entities/notification.js";
import { FamilyName } from "../../../../../../src/contexts/family-access/domain/value-objects/family-name.js";
import { InvitationId } from "../../../../../../src/contexts/family-access/domain/value-objects/invitation-id.js";
import { NotificationType } from "../../../../../../src/contexts/family-access/domain/value-objects/notification-type.js";
import { UserId } from "../../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { DrizzleFamilyRepository } from "../../../../../../src/contexts/family-access/infrastructure/persistence/drizzle-family.repository.js";
import { DrizzleNotificationRepository } from "../../../../../../src/contexts/family-access/infrastructure/persistence/drizzle-notification.repository.js";
import { families } from "../../../../../../src/contexts/family-access/infrastructure/persistence/schema.js";
import { db } from "../../../../../../src/platform/db/connection.js";

const hasDatabase = Boolean(process.env.DATABASE_URL);
const skip = hasDatabase ? false : "requiere DATABASE_URL";

const familyRepository = new DrizzleFamilyRepository();
const notificationRepository = new DrizzleNotificationRepository();
const createdFamilyIds: string[] = [];

after(async () => {
  if (!hasDatabase) return;
  // las notificaciones se borran en cascada al eliminar la familia (onDelete: "cascade").
  for (const id of createdFamilyIds) {
    await db.delete(families).where(eq(families.id, id));
  }
});

async function givenNotification(recipientId: UserId, createdAt = new Date()) {
  const family = Family.create(FamilyName.of("Familia notificada"), recipientId);
  createdFamilyIds.push(family.id.toString());
  await familyRepository.save(family);
  const notification = Notification.create({
    recipientId,
    type: NotificationType.InvitationDeclined,
    familyId: family.id,
    invitationId: InvitationId.generate(),
    actorId: UserId.generate(),
    now: createdAt,
  });
  await notificationRepository.save(notification);
  return notification;
}

describe("Persistencia Drizzle de notificaciones (integración)", () => {
  test("guarda y recupera una notificación, y persiste su lectura", { skip }, async () => {
    const recipient = UserId.generate();
    const notification = await givenNotification(recipient);

    const found = await notificationRepository.findById(notification.id);
    assert.ok(found);
    assert.equal(found.type, NotificationType.InvitationDeclined);
    assert.equal(found.isRead, false);

    found.markAsRead();
    await notificationRepository.save(found);
    assert.equal((await notificationRepository.findById(notification.id))?.isRead, true);
  });

  test("busca por destinatario respetando el instante mínimo", { skip }, async () => {
    const recipient = UserId.generate();
    const recent = await givenNotification(recipient);
    await givenNotification(recipient, new Date(Date.now() - 100 * 86_400_000));
    await givenNotification(UserId.generate());

    const found = await notificationRepository.findByRecipient(
      recipient,
      new Date(Date.now() - 90 * 86_400_000),
    );

    assert.deepEqual(
      found.map((n) => n.id.toString()),
      [recent.id.toString()],
    );
  });

  test("marca como leídas todas las del destinatario sin tocar las de otros", {
    skip,
  }, async () => {
    const recipient = UserId.generate();
    const mine = await givenNotification(recipient);
    const theirs = await givenNotification(UserId.generate());

    await notificationRepository.markAllAsRead(recipient, new Date());

    assert.equal((await notificationRepository.findById(mine.id))?.isRead, true);
    assert.equal((await notificationRepository.findById(theirs.id))?.isRead, false);
  });
});
