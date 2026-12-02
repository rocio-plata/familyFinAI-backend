// tests/unit/contexts/family-access/http/notifications.route.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import type { FastifyInstance } from "fastify";
import { UserId } from "../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { buildApp } from "../../../../../src/platform/app.js";
import { FakeJwtService } from "../../../platform/auth/doubles/fake-jwt-service.js";
import { FakeEventBus } from "../../../shared/doubles/fake-event-bus.js";
import { buildTestIdentityDependencies } from "../../identity/build-test-identity-dependencies.js";
import { buildTestFamilyAccessDependencies } from "../build-test-family-access-dependencies.js";
import { buildScenario, type Scenario } from "../helpers/notification-fixtures.js";

describe("Rutas de notificaciones", () => {
  let app: FastifyInstance;
  let s: Scenario;
  let auth: (userId: UserId) => Promise<{ authorization: string }>;

  beforeEach(async () => {
    s = await buildScenario();
    const jwtService = new FakeJwtService();
    auth = async (userId) => ({ authorization: `Bearer ${await jwtService.sign(userId)}` });
    app = buildApp({
      jwtService,
      identity: buildTestIdentityDependencies(),
      familyAccess: buildTestFamilyAccessDependencies({
        familyRepository: s.familyRepository,
        invitationRepository: s.invitationRepository,
        notificationRepository: s.notificationRepository,
        userDirectory: s.userDirectory,
        eventBus: new FakeEventBus(),
      }),
    });
  });

  async function declineAsRecipient(invitationId: string) {
    return app.inject({
      method: "POST",
      url: `/invitations/${invitationId}/decline`,
      headers: await auth(s.recipientId),
    });
  }

  test("GET /me/notifications exige autenticación", async () => {
    const response = await app.inject({ method: "GET", url: "/me/notifications" });

    assert.equal(response.statusCode, 401);
  });

  test("GET /me/notifications lista la invitación recibida sin exponer correos", async () => {
    const invitation = await s.invite();

    const response = await app.inject({
      method: "GET",
      url: "/me/notifications",
      headers: await auth(s.recipientId),
    });

    assert.equal(response.statusCode, 200);
    const body = JSON.parse(response.body);
    assert.equal(body.total, 1);
    assert.equal(body.limit, 20);
    assert.equal(body.offset, 0);
    assert.equal(body.items[0].id, invitation.id.toString());
    assert.equal(body.items[0].type, "INVITATION_RECEIVED");
    assert.equal(body.items[0].isRead, false);
    assert.equal(body.items[0].invitation.status, "PENDING");
    assert.equal(body.items[0].invitation.role, "MEMBER");
    assert.equal(body.items[0].actor.displayName, "Rocío");
    assert.equal(typeof body.items[0].createdAt, "string");
    assert.ok(!response.body.includes("@"));
  });

  test("rechazar una invitación genera INVITATION_DECLINED solo para quien invitó", async () => {
    const invitation = await s.invite();

    assert.equal((await declineAsRecipient(invitation.id.toString())).statusCode, 204);

    const owner = await app.inject({
      method: "GET",
      url: "/me/notifications",
      headers: await auth(s.ownerId),
    });
    const items = JSON.parse(owner.body).items;
    assert.equal(items.length, 1);
    assert.equal(items[0].type, "INVITATION_DECLINED");
    assert.equal(items[0].actor.displayName, "Persona");
    assert.equal(items[0].isRead, false);

    const recipient = await app.inject({
      method: "GET",
      url: "/me/notifications",
      headers: await auth(s.recipientId),
    });
    const received = JSON.parse(recipient.body).items;
    assert.equal(received[0].invitation.status, "DECLINED");
    assert.equal(received[0].isRead, true);
  });

  test("aceptar una invitación genera INVITATION_ACCEPTED para quien invitó", async () => {
    const invitation = await s.invite();

    const accept = await app.inject({
      method: "POST",
      url: `/invitations/${invitation.id.toString()}/accept`,
      headers: await auth(s.recipientId),
    });
    assert.equal(accept.statusCode, 204);

    const owner = await app.inject({
      method: "GET",
      url: "/me/notifications",
      headers: await auth(s.ownerId),
    });
    assert.equal(JSON.parse(owner.body).items[0].type, "INVITATION_ACCEPTED");
  });

  test("valida limit y offset del querystring", async () => {
    const headers = await auth(s.ownerId);

    for (const query of ["limit=0", "limit=51", "limit=abc", "offset=-1"]) {
      const response = await app.inject({
        method: "GET",
        url: `/me/notifications?${query}`,
        headers,
      });
      assert.equal(response.statusCode, 400, query);
      assert.equal(JSON.parse(response.body).error, "HTTP.INVALID_REQUEST_BODY");
    }
  });

  test("admite limit y offset numéricos enviados como texto", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/me/notifications?limit=5&offset=1",
      headers: await auth(s.ownerId),
    });

    const body = JSON.parse(response.body);
    assert.equal(response.statusCode, 200);
    assert.equal(body.limit, 5);
    assert.equal(body.offset, 1);
  });

  test("GET /me/notifications/unread-count cuenta pendientes y baja al responder", async () => {
    const invitation = await s.invite();
    const headers = await auth(s.recipientId);

    const before = await app.inject({
      method: "GET",
      url: "/me/notifications/unread-count",
      headers,
    });
    assert.equal(before.statusCode, 200);
    assert.deepEqual(JSON.parse(before.body), { count: 1 });

    await declineAsRecipient(invitation.id.toString());

    const after = await app.inject({
      method: "GET",
      url: "/me/notifications/unread-count",
      headers,
    });
    assert.deepEqual(JSON.parse(after.body), { count: 0 });
    const owner = await app.inject({
      method: "GET",
      url: "/me/notifications/unread-count",
      headers: await auth(s.ownerId),
    });
    assert.deepEqual(JSON.parse(owner.body), { count: 1 });
  });

  test("POST /me/notifications/:id/read la marca como leída y baja el contador", async () => {
    const invitation = await s.invite();
    await declineAsRecipient(invitation.id.toString());
    const headers = await auth(s.ownerId);
    const list = await app.inject({ method: "GET", url: "/me/notifications", headers });
    const id = JSON.parse(list.body).items[0].id;

    const first = await app.inject({
      method: "POST",
      url: `/me/notifications/${id}/read`,
      headers,
    });
    const second = await app.inject({
      method: "POST",
      url: `/me/notifications/${id}/read`,
      headers,
    });

    assert.equal(first.statusCode, 204);
    assert.equal(second.statusCode, 204);
    const count = await app.inject({
      method: "GET",
      url: "/me/notifications/unread-count",
      headers,
    });
    assert.deepEqual(JSON.parse(count.body), { count: 0 });
  });

  test("POST /me/notifications/:id/read responde 404 con código de dominio si es ajena o no existe", async () => {
    const invitation = await s.invite();
    await declineAsRecipient(invitation.id.toString());
    const ownerList = await app.inject({
      method: "GET",
      url: "/me/notifications",
      headers: await auth(s.ownerId),
    });
    const id = JSON.parse(ownerList.body).items[0].id;

    const foreign = await app.inject({
      method: "POST",
      url: `/me/notifications/${id}/read`,
      headers: await auth(s.recipientId),
    });
    const missing = await app.inject({
      method: "POST",
      url: `/me/notifications/${UserId.generate().toString()}/read`,
      headers: await auth(s.ownerId),
    });

    assert.equal(foreign.statusCode, 404);
    assert.equal(JSON.parse(foreign.body).error, "FAMILY_ACCESS.NOTIFICATION_NOT_FOUND");
    assert.equal(missing.statusCode, 404);
  });

  test("POST /me/notifications/:id/read con un id inválido responde 400", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/me/notifications/no-es-uuid/read",
      headers: await auth(s.ownerId),
    });

    assert.equal(response.statusCode, 400);
  });

  test("POST /me/notifications/read-all es idempotente y no toca las invitaciones pendientes", async () => {
    const pending = await s.invite();
    const headers = await auth(s.recipientId);

    const first = await app.inject({ method: "POST", url: "/me/notifications/read-all", headers });
    const second = await app.inject({ method: "POST", url: "/me/notifications/read-all", headers });

    assert.equal(first.statusCode, 204);
    assert.equal(second.statusCode, 204);
    const count = await app.inject({
      method: "GET",
      url: "/me/notifications/unread-count",
      headers,
    });
    assert.deepEqual(JSON.parse(count.body), { count: 1 });
    assert.equal((await s.invitationRepository.findById(pending.id))?.status, "PENDING");
  });
});
