// tests/unit/contexts/family-access/helpers/notification-fixtures.ts
import { Family } from "../../../../../src/contexts/family-access/domain/entities/family.js";
import { Invitation } from "../../../../../src/contexts/family-access/domain/entities/invitation.js";
import type { UserDirectoryPort } from "../../../../../src/contexts/family-access/domain/ports/user-directory.port.js";
import { FamilyName } from "../../../../../src/contexts/family-access/domain/value-objects/family-name.js";
import { Role } from "../../../../../src/contexts/family-access/domain/value-objects/role.js";
import { UserId } from "../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { EmailAddress } from "../../../../../src/shared-kernel/domain/email-address.js";
import { InMemoryFamilyRepository } from "../doubles/in-memory-family.repository.js";
import { InMemoryInvitationRepository } from "../doubles/in-memory-invitation.repository.js";
import { InMemoryNotificationRepository } from "../doubles/in-memory-notification.repository.js";

const RECIPIENT_EMAIL = "persona@example.com";

// directorio con correos y nombres visibles; nunca expone correos en las notificaciones
function buildDirectory(
  users: Array<{ userId: UserId; email: string; displayName: string }>,
): UserDirectoryPort {
  return {
    findUserIdByEmail: async (email) =>
      users.find((u) => u.email === email.toString())?.userId ?? null,
    findEmailByUserId: async (userId) => users.find((u) => u.userId.equals(userId))?.email ?? null,
    findProfilesByIds: async (ids) => users.filter((u) => ids.some((id) => id.equals(u.userId))),
  };
}

type Scenario = Awaited<ReturnType<typeof buildScenario>>;

async function buildScenario() {
  const familyRepository = new InMemoryFamilyRepository();
  const invitationRepository = new InMemoryInvitationRepository();
  const notificationRepository = new InMemoryNotificationRepository();
  const ownerId = UserId.generate();
  const recipientId = UserId.generate();
  const family = Family.create(FamilyName.of("Familia Gómez"), ownerId);
  await familyRepository.save(family);
  const userDirectory = buildDirectory([
    { userId: ownerId, email: "owner@example.com", displayName: "Rocío" },
    { userId: recipientId, email: RECIPIENT_EMAIL, displayName: "Persona" },
  ]);

  async function invite(
    email = RECIPIENT_EMAIL,
    invitedBy: UserId = ownerId,
    createdAt?: Date,
  ): Promise<Invitation> {
    const invitation = Invitation.create(
      family.id,
      EmailAddress.of(email),
      Role.member(),
      invitedBy,
    );
    invitation.pullDomainEvents();
    const stored = createdAt
      ? Invitation.reconstitute({
          id: invitation.id.toString(),
          familyId: family.id.toString(),
          invitedEmail: email,
          role: "MEMBER",
          status: invitation.status,
          expiresAt: new Date(createdAt.getTime() + 7 * 86_400_000),
          invitedUserId: null,
          invitedBy: invitedBy.toString(),
          createdAt,
        })
      : invitation;
    await invitationRepository.save(stored);
    return stored;
  }

  return {
    familyRepository,
    invitationRepository,
    notificationRepository,
    ownerId,
    recipientId,
    family,
    userDirectory,
    invite,
  };
}

export type { Scenario };
export { buildDirectory, buildScenario, RECIPIENT_EMAIL };
