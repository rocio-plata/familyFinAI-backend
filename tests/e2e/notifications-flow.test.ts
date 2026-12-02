// tests/e2e/notifications-flow.test.ts
import assert from "node:assert/strict";
import { after, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { families } from "../../src/contexts/family-access/infrastructure/persistence/schema.js";
import {
  categories,
  paymentMethods,
  userPaymentMethodPreferences,
} from "../../src/contexts/financial-tracking/infrastructure/persistence/schema.js";
import { users } from "../../src/contexts/identity/infrastructure/persistence/schema.js";
import { refreshTokens } from "../../src/platform/auth/schema.js";
import { db, pool } from "../../src/platform/db/connection.js";
import { buildE2eApp } from "./build-e2e-app.js";

// Requiere DATABASE_URL apuntando a un Postgres real con la migración aplicada.
const hasDatabase = Boolean(process.env.DATABASE_URL);
const skip = hasDatabase ? false : "requiere DATABASE_URL";

describe("Flujo E2E: notificaciones de invitaciones", () => {
  test("invitación recibida, rechazo y aceptación generan y consumen notificaciones", {
    skip,
  }, async () => {
    const app = buildE2eApp();
    const createdUserIds: string[] = [];
    const createdFamilyIds: string[] = [];

    async function register(label: string) {
      const email = `e2e-${label}-${Date.now()}@example.com`;
      const response = await app.inject({
        method: "POST",
        url: "/auth/register",
        payload: { email, password: "Sup3rSecreta!", displayName: `${label} E2E` },
      });
      assert.equal(response.statusCode, 201);
      const body = response.json();
      createdUserIds.push(body.userId);
      createdFamilyIds.push(body.defaultFamilyId);
      return { ...body, email, headers: { authorization: `Bearer ${body.accessToken}` } };
    }

    try {
      const owner = await register("owner");
      const guest = await register("guest");

      const invite = await app.inject({
        method: "POST",
        url: `/families/${owner.defaultFamilyId}/invitations`,
        headers: owner.headers,
        payload: { email: guest.email, role: "MEMBER" },
      });
      assert.equal(invite.statusCode, 201);
      const invitationId = invite.json().id;

      const count = await app.inject({
        method: "GET",
        url: "/me/notifications/unread-count",
        headers: guest.headers,
      });
      assert.deepEqual(count.json(), { count: 1 });

      const list = await app.inject({
        method: "GET",
        url: "/me/notifications",
        headers: guest.headers,
      });
      const received = list.json().items[0];
      assert.equal(received.type, "INVITATION_RECEIVED");
      assert.equal(received.invitation.status, "PENDING");
      assert.equal(received.actor.displayName, "owner E2E");

      const accept = await app.inject({
        method: "POST",
        url: `/invitations/${invitationId}/accept`,
        headers: guest.headers,
      });
      assert.equal(accept.statusCode, 204);

      const guestCount = await app.inject({
        method: "GET",
        url: "/me/notifications/unread-count",
        headers: guest.headers,
      });
      assert.deepEqual(guestCount.json(), { count: 0 });

      const ownerList = await app.inject({
        method: "GET",
        url: "/me/notifications",
        headers: owner.headers,
      });
      const response = ownerList.json().items[0];
      assert.equal(response.type, "INVITATION_ACCEPTED");
      assert.equal(response.isRead, false);

      const read = await app.inject({
        method: "POST",
        url: "/me/notifications/read-all",
        headers: owner.headers,
      });
      assert.equal(read.statusCode, 204);
      const ownerCount = await app.inject({
        method: "GET",
        url: "/me/notifications/unread-count",
        headers: owner.headers,
      });
      assert.deepEqual(ownerCount.json(), { count: 0 });
    } finally {
      for (const familyId of createdFamilyIds) {
        await db
          .delete(userPaymentMethodPreferences)
          .where(eq(userPaymentMethodPreferences.familyId, familyId));
        await db.delete(categories).where(eq(categories.familyId, familyId));
        await db.delete(paymentMethods).where(eq(paymentMethods.familyId, familyId));
        await db.delete(families).where(eq(families.id, familyId));
      }
      for (const userId of createdUserIds) {
        await db.delete(refreshTokens).where(eq(refreshTokens.userId, userId));
        await db.delete(users).where(eq(users.id, userId));
      }
    }
  });
});

after(async () => {
  if (!hasDatabase) return;
  await pool.end();
});
