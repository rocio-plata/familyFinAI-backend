// tests/unit/contexts/family-access/get-my-notifications.query.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { GetMyNotificationsQuery } from "../../../../src/contexts/family-access/application/queries/get-my-notifications.query.js";
import { Notification } from "../../../../src/contexts/family-access/domain/entities/notification.js";
import { NotificationType } from "../../../../src/contexts/family-access/domain/value-objects/notification-type.js";
import type { UserId } from "../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { InMemoryFamilyRepository } from "./doubles/in-memory-family.repository.js";
import { buildScenario, type Scenario } from "./helpers/notification-fixtures.js";

describe("GetMyNotificationsQuery", () => {
  let s: Scenario;
  let query: GetMyNotificationsQuery;

  beforeEach(async () => {
    s = await buildScenario();
    query = new GetMyNotificationsQuery(
      s.familyRepository,
      s.invitationRepository,
      s.notificationRepository,
      s.userDirectory,
    );
  });

  async function respond(
    recipientId: UserId,
    type: NotificationType.InvitationAccepted | NotificationType.InvitationDeclined,
    createdAt: Date,
  ): Promise<Notification> {
    const notification = Notification.create({
      recipientId,
      type,
      familyId: s.family.id,
      invitationId: (await s.invite("otra@example.com")).id,
      actorId: s.recipientId,
      now: createdAt,
    });
    await s.notificationRepository.save(notification);
    return notification;
  }

  test("muestra una invitación recibida con rol, vencimiento, estado y nombre de quien invita", async () => {
    const invitation = await s.invite();

    const page = await query.execute({ userId: s.recipientId });

    assert.equal(page.total, 1);
    const [item] = page.items;
    assert.equal(item?.id, invitation.id.toString());
    assert.equal(item?.type, NotificationType.InvitationReceived);
    assert.equal(item?.isRead, false);
    assert.deepEqual(item?.family, { id: s.family.id.toString(), name: "Familia Gómez" });
    assert.deepEqual(item?.actor, { displayName: "Rocío" });
    assert.deepEqual(item?.invitation, {
      id: invitation.id.toString(),
      role: "MEMBER",
      status: "PENDING",
      expiresAt: invitation.expiresAt,
    });
  });

  test("una invitación recibida ya resuelta se muestra leída y con su estado", async () => {
    const invitation = await s.invite();
    invitation.revoke();
    await s.invitationRepository.save(invitation);

    const [item] = (await query.execute({ userId: s.recipientId })).items;

    assert.equal(item?.isRead, true);
    assert.equal(item?.invitation?.status, "REVOKED");
  });

  test("una invitación pendiente vencida se muestra como EXPIRED y leída", async () => {
    const old = new Date(Date.now() - 10 * 86_400_000);
    await s.invite("persona@example.com", s.ownerId, old);

    const [item] = (await query.execute({ userId: s.recipientId })).items;

    assert.equal(item?.invitation?.status, "EXPIRED");
    assert.equal(item?.isRead, true);
  });

  test("incluye las respuestas recibidas con el nombre de quien respondió, sin correos", async () => {
    await respond(s.ownerId, NotificationType.InvitationAccepted, new Date());

    const page = await query.execute({ userId: s.ownerId });

    const [item] = page.items;
    assert.equal(item?.type, NotificationType.InvitationAccepted);
    assert.deepEqual(item?.actor, { displayName: "Persona" });
    assert.equal(item?.invitation, undefined);
    assert.ok(!JSON.stringify(page).includes("@"));
  });

  test("ordena de la más reciente a la más antigua mezclando ambos orígenes", async () => {
    const now = Date.now();
    await respond(s.recipientId, NotificationType.InvitationDeclined, new Date(now - 3_000));
    await s.invite("persona@example.com", s.ownerId, new Date(now - 2_000));
    await respond(s.recipientId, NotificationType.InvitationAccepted, new Date(now - 1_000));

    const types = (await query.execute({ userId: s.recipientId })).items.map((i) => i.type);

    assert.deepEqual(types, [
      NotificationType.InvitationAccepted,
      NotificationType.InvitationReceived,
      NotificationType.InvitationDeclined,
    ]);
  });

  test("no muestra notificaciones de otras personas", async () => {
    await respond(s.ownerId, NotificationType.InvitationAccepted, new Date());
    await s.invite("otra@example.com");

    assert.equal((await query.execute({ userId: s.recipientId })).total, 0);
  });

  test("pagina con limit y offset e informa el total", async () => {
    const now = Date.now();
    for (let i = 0; i < 5; i++) {
      await respond(s.ownerId, NotificationType.InvitationAccepted, new Date(now - i * 1_000));
    }

    const page = await query.execute({ userId: s.ownerId, limit: 2, offset: 2 });

    assert.equal(page.total, 5);
    assert.equal(page.items.length, 2);
    assert.equal(page.limit, 2);
    assert.equal(page.offset, 2);
  });

  test("usa 20 por página por defecto y limita el máximo a 50", async () => {
    const defaults = await query.execute({ userId: s.ownerId });
    const capped = await query.execute({ userId: s.ownerId, limit: 500 });

    assert.equal(defaults.limit, 20);
    assert.equal(capped.limit, 50);
  });

  test("no devuelve notificaciones más antiguas que la retención de 90 días", async () => {
    const old = new Date(Date.now() - 91 * 86_400_000);
    await respond(s.ownerId, NotificationType.InvitationAccepted, old);

    assert.equal((await query.execute({ userId: s.ownerId })).total, 0);
  });

  test("omite invitaciones de una familia que ya no existe", async () => {
    await s.invite();
    const orphanQuery = new GetMyNotificationsQuery(
      new InMemoryFamilyRepository(),
      s.invitationRepository,
      s.notificationRepository,
      s.userDirectory,
    );

    assert.equal((await orphanQuery.execute({ userId: s.recipientId })).total, 0);
  });
});
