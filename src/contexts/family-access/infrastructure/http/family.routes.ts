// /src/contexts/family-access/infrastructure/http/family.routes.ts
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import { EmailAddress } from "../../../../shared-kernel/domain/email-address.js";
import type { AcceptInvitationUseCase } from "../../application/commands/accept-invitation.usecase.js";
import type { ChangeDefaultCurrencyUseCase } from "../../application/commands/change-default-currency.usecase.js";
import type { ChangeMemberRoleUseCase } from "../../application/commands/change-member-role.usecase.js";
import type { CreateFamilyUseCase } from "../../application/commands/create-family.usecase.js";
import type { DeclineInvitationUseCase } from "../../application/commands/decline-invitation.usecase.js";
import type { DeleteFamilyUseCase } from "../../application/commands/delete-family.usecase.js";
import type { InviteMemberUseCase } from "../../application/commands/invite-member.usecase.js";
import type { RemoveMemberUseCase } from "../../application/commands/remove-member.usecase.js";
import type { RenameFamilyUseCase } from "../../application/commands/rename-family.usecase.js";
import type { ReorderMyFamiliesUseCase } from "../../application/commands/reorder-my-families.usecase.js";
import type { RevokeInvitationUseCase } from "../../application/commands/revoke-invitation.usecase.js";
import type { GetFamiliesForUserQuery } from "../../application/queries/get-families-for-user.query.js";
import type { GetFamilyDeletionImpactQuery } from "../../application/queries/get-family-deletion-impact.query.js";
import type { GetFamilyInvitationsQuery } from "../../application/queries/get-family-invitations.query.js";
import type { GetFamilyMembersQuery } from "../../application/queries/get-family-members.query.js";
import type { GetFamilyMembershipQuery } from "../../application/queries/get-family-membership.query.js";
import type { GetFamilySettingsQuery } from "../../application/queries/get-family-settings.query.js";
import type { GetMyPendingInvitationsQuery } from "../../application/queries/get-my-pending-invitations.query.js";
import type { UserDirectoryPort } from "../../domain/ports/user-directory.port.js";
import { FamilyId } from "../../domain/value-objects/family-id.js";
import { InvitationId } from "../../domain/value-objects/invitation-id.js";
import { Role } from "../../domain/value-objects/role.js";
import { UserId } from "../../domain/value-objects/user-id.js";

interface FamilyRoutesDependencies {
  authenticate: preHandlerHookHandler;
  requireFamilyMembership: (minRole?: Role) => preHandlerHookHandler;
  createFamilyUseCase: CreateFamilyUseCase;
  renameFamilyUseCase: RenameFamilyUseCase;
  deleteFamilyUseCase: DeleteFamilyUseCase;
  getFamilyDeletionImpactQuery: GetFamilyDeletionImpactQuery;
  inviteMemberUseCase: InviteMemberUseCase;
  acceptInvitationUseCase: AcceptInvitationUseCase;
  declineInvitationUseCase: DeclineInvitationUseCase;
  getMyPendingInvitationsQuery: GetMyPendingInvitationsQuery;
  getFamilyInvitationsQuery: GetFamilyInvitationsQuery;
  userDirectory: UserDirectoryPort;
  revokeInvitationUseCase: RevokeInvitationUseCase;
  removeMemberUseCase: RemoveMemberUseCase;
  changeMemberRoleUseCase: ChangeMemberRoleUseCase;
  changeDefaultCurrencyUseCase: ChangeDefaultCurrencyUseCase;
  reorderMyFamiliesUseCase: ReorderMyFamiliesUseCase;
  getFamiliesForUserQuery: GetFamiliesForUserQuery;
  getFamilyMembersQuery: GetFamilyMembersQuery;
  getFamilyMembershipQuery: GetFamilyMembershipQuery;
  getFamilySettingsQuery: GetFamilySettingsQuery;
}

function registerFamilyRoutes(app: FastifyInstance, deps: FamilyRoutesDependencies): void {
  app.post(
    "/families",
    {
      preHandler: [deps.authenticate],
      schema: {
        body: {
          type: "object",
          required: ["name"],
          properties: { name: { type: "string", minLength: 1 } },
        },
      },
    },
    async (request, reply) => {
      const { name } = request.body as { name: string };

      const family = await deps.createFamilyUseCase.execute({ name, createdBy: request.userId });

      return reply.code(201).send({
        id: family.id.toString(),
        name: family.name.toString(),
        defaultCurrency: family.defaultCurrency.toString(),
      });
    },
  );

  app.patch(
    "/families/:familyId",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership(Role.owner())],
      schema: {
        params: {
          type: "object",
          required: ["familyId"],
          properties: { familyId: { type: "string" } },
        },
        body: {
          type: "object",
          required: ["name"],
          properties: { name: { type: "string", minLength: 1 } },
        },
      },
    },
    async (request, reply) => {
      const { familyId } = request.params as { familyId: string };
      const { name } = request.body as { name: string };

      await deps.renameFamilyUseCase.execute({
        familyId: FamilyId.of(familyId),
        name,
        renamedBy: request.userId,
      });

      return reply.code(204).send();
    },
  );

  app.get(
    "/families/:familyId/deletion-impact",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership(Role.owner())],
      schema: {
        params: {
          type: "object",
          required: ["familyId"],
          properties: { familyId: { type: "string" } },
        },
      },
    },
    async (request, reply) => {
      const { familyId } = request.params as { familyId: string };
      const impact = await deps.getFamilyDeletionImpactQuery.execute({
        familyId: FamilyId.of(familyId),
      });
      return reply.code(200).send(impact);
    },
  );

  // POST y no DELETE: el nombre va en el cuerpo, que algunos intermediarios descartan en un DELETE
  app.post(
    "/families/:familyId/deletion",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership(Role.owner())],
      schema: {
        params: {
          type: "object",
          required: ["familyId"],
          properties: { familyId: { type: "string" } },
        },
        body: {
          type: "object",
          required: ["confirmationName"],
          properties: { confirmationName: { type: "string" } },
        },
      },
    },
    async (request, reply) => {
      const { familyId } = request.params as { familyId: string };
      const { confirmationName } = request.body as { confirmationName: string };

      await deps.deleteFamilyUseCase.execute({
        familyId: FamilyId.of(familyId),
        confirmationName,
        deletedBy: request.userId,
      });

      return reply.code(204).send();
    },
  );

  app.get("/me/families", { preHandler: [deps.authenticate] }, async (request, reply) => {
    const families = await deps.getFamiliesForUserQuery.execute({ userId: request.userId });

    return reply.code(200).send(
      families.map((family) => ({
        familyId: family.familyId.toString(),
        name: family.name,
        role: family.role.isOwner() ? "OWNER" : "MEMBER",
        defaultCurrency: family.defaultCurrency,
        memberCount: family.memberCount,
      })),
    );
  });

  app.get("/me/invitations", { preHandler: [deps.authenticate] }, async (request, reply) => {
    const invitations = await deps.getMyPendingInvitationsQuery.execute({ userId: request.userId });
    return reply.code(200).send(
      invitations.map((invitation) => ({
        ...invitation,
        expiresAt: invitation.expiresAt.toISOString(),
      })),
    );
  });

  app.put(
    "/me/families/order",
    {
      preHandler: [deps.authenticate],
      schema: {
        body: {
          type: "object",
          required: ["orderedFamilyIds"],
          properties: {
            orderedFamilyIds: {
              type: "array",
              items: { type: "string", minLength: 1 },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const { orderedFamilyIds } = request.body as { orderedFamilyIds: string[] };

      await deps.reorderMyFamiliesUseCase.execute({
        userId: request.userId,
        orderedFamilyIds: orderedFamilyIds.map((familyId) => FamilyId.of(familyId)),
      });

      return reply.code(204).send();
    },
  );

  app.get(
    "/families/:familyId/members",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: {
          type: "object",
          required: ["familyId"],
          properties: { familyId: { type: "string" } },
        },
      },
    },
    async (request, reply) => {
      const { familyId } = request.params as { familyId: string };

      const members = await deps.getFamilyMembersQuery.execute({
        familyId: FamilyId.of(familyId),
        requestedBy: request.userId,
        ...(request.familyContext ? { requestedByRole: request.familyContext.role } : {}),
      });

      return reply.code(200).send(
        members.map((m) => ({
          userId: m.userId.toString(),
          role: m.role.isOwner() ? "OWNER" : "MEMBER",
          joinedAt: m.joinedAt.toISOString(),
          displayName: m.displayName,
          ...(m.email !== undefined ? { email: m.email } : {}),
        })),
      );
    },
  );

  app.get(
    "/families/:familyId/invitations",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership(Role.owner())],
      schema: {
        params: {
          type: "object",
          required: ["familyId"],
          properties: { familyId: { type: "string" } },
        },
        querystring: {
          type: "object",
          properties: { status: { type: "string", enum: ["PENDING", "ALL"] } },
        },
      },
    },
    async (request, reply) => {
      const { familyId } = request.params as { familyId: string };
      const { status } = request.query as { status?: "PENDING" | "ALL" };
      const invitations = await deps.getFamilyInvitationsQuery.execute({
        familyId: FamilyId.of(familyId),
        ...(status ? { status } : {}),
      });
      return reply.code(200).send(
        invitations.map((invitation) => ({
          ...invitation,
          expiresAt: invitation.expiresAt.toISOString(),
        })),
      );
    },
  );

  app.get(
    "/families/:familyId/members/me",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: {
          type: "object",
          required: ["familyId"],
          properties: { familyId: { type: "string" } },
        },
      },
    },
    async (request, reply) => {
      const { familyId } = request.params as { familyId: string };

      const membership = await deps.getFamilyMembershipQuery.execute({
        familyId: FamilyId.of(familyId),
        userId: request.userId,
      });
      // requireFamilyMembership ya garantizó que la membresía existe
      if (!membership) throw new Error("Unreachable: membership already verified by preHandler");

      return reply.code(200).send({
        familyId: membership.familyId.toString(),
        userId: membership.userId.toString(),
        role: membership.role.isOwner() ? "OWNER" : "MEMBER",
        joinedAt: membership.joinedAt.toISOString(),
      });
    },
  );

  app.post(
    "/invitations/:invitationId/accept",
    {
      preHandler: [deps.authenticate],
      schema: {
        params: {
          type: "object",
          required: ["invitationId"],
          properties: { invitationId: { type: "string" } },
        },
      },
    },
    async (request, reply) => {
      const { invitationId } = request.params as { invitationId: string };

      await deps.acceptInvitationUseCase.execute({
        invitationId: InvitationId.of(invitationId),
        acceptingUserId: request.userId,
      });

      return reply.code(204).send();
    },
  );

  app.delete(
    "/invitations/:invitationId",
    {
      preHandler: [deps.authenticate],
      schema: {
        params: {
          type: "object",
          required: ["invitationId"],
          properties: { invitationId: { type: "string" } },
        },
      },
    },
    async (request, reply) => {
      const { invitationId } = request.params as { invitationId: string };

      await deps.revokeInvitationUseCase.execute({
        invitationId: InvitationId.of(invitationId),
        revokedBy: request.userId,
      });

      return reply.code(204).send();
    },
  );

  app.post(
    "/invitations/:invitationId/decline",
    {
      preHandler: [deps.authenticate],
      schema: {
        params: {
          type: "object",
          required: ["invitationId"],
          properties: { invitationId: { type: "string" } },
        },
      },
    },
    async (request, reply) => {
      const { invitationId } = request.params as { invitationId: string };
      await deps.declineInvitationUseCase.execute({
        invitationId: InvitationId.of(invitationId),
        userId: request.userId,
      });
      return reply.code(204).send();
    },
  );

  app.delete(
    "/families/:familyId/members/:memberId",
    {
      // cualquier miembro puede salir (memberId = su propio id); quitar a otro lo exige
      // `Family.removeMember` a nivel de dominio (solo OWNER)
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: {
          type: "object",
          required: ["familyId", "memberId"],
          properties: {
            familyId: { type: "string" },
            memberId: { type: "string" },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId, memberId } = request.params as { familyId: string; memberId: string };

      await deps.removeMemberUseCase.execute({
        familyId: FamilyId.of(familyId),
        memberId: UserId.of(memberId),
        removedBy: request.userId,
      });

      return reply.code(204).send();
    },
  );

  app.patch(
    "/families/:familyId/members/:memberId/role",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership(Role.owner())],
      schema: {
        params: {
          type: "object",
          required: ["familyId", "memberId"],
          properties: {
            familyId: { type: "string" },
            memberId: { type: "string" },
          },
        },
        body: {
          type: "object",
          required: ["newRole"],
          properties: { newRole: { type: "string", enum: ["OWNER", "MEMBER"] } },
        },
      },
    },
    async (request, reply) => {
      const { familyId, memberId } = request.params as { familyId: string; memberId: string };
      const { newRole } = request.body as { newRole: "OWNER" | "MEMBER" };

      await deps.changeMemberRoleUseCase.execute({
        familyId: FamilyId.of(familyId),
        memberId: UserId.of(memberId),
        newRole: newRole === "OWNER" ? Role.owner() : Role.member(),
        changedBy: request.userId,
      });

      return reply.code(204).send();
    },
  );

  app.patch(
    "/families/:familyId/settings/currency",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership(Role.owner())],
      schema: {
        params: {
          type: "object",
          required: ["familyId"],
          properties: { familyId: { type: "string" } },
        },
        body: {
          type: "object",
          required: ["newCurrency"],
          properties: { newCurrency: { type: "string", minLength: 1 } },
        },
      },
    },
    async (request, reply) => {
      const { familyId } = request.params as { familyId: string };
      const { newCurrency } = request.body as { newCurrency: string };

      await deps.changeDefaultCurrencyUseCase.execute({
        familyId: FamilyId.of(familyId),
        newCurrency,
        changedBy: request.userId,
      });

      return reply.code(204).send();
    },
  );

  app.get(
    "/families/:familyId/settings",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: {
          type: "object",
          required: ["familyId"],
          properties: { familyId: { type: "string", minLength: 1 } },
        },
      },
    },
    async (request, reply) => {
      const { familyId } = request.params as { familyId: string };
      const settings = await deps.getFamilySettingsQuery.execute({
        familyId: FamilyId.of(familyId),
      });

      return reply.code(200).send(settings);
    },
  );

  app.post(
    "/families/:familyId/invitations",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership(Role.owner())],
      schema: {
        params: {
          type: "object",
          required: ["familyId"],
          properties: { familyId: { type: "string" } },
        },
        body: {
          type: "object",
          required: ["email", "role"],
          properties: {
            email: { type: "string", minLength: 1 },
            role: { type: "string", enum: ["OWNER", "MEMBER"] },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId } = request.params as { familyId: string };
      const { email, role } = request.body as { email: string; role: "OWNER" | "MEMBER" };

      const invitation = await deps.inviteMemberUseCase.execute({
        familyId: FamilyId.of(familyId),
        email: EmailAddress.of(email),
        role: role === "OWNER" ? Role.owner() : Role.member(),
        invitedBy: request.userId,
      });

      return reply.code(201).send({
        id: invitation.id.toString(),
        familyId: invitation.familyId.toString(),
        invitedEmail: invitation.invitedEmail.toString(),
        role: invitation.role.isOwner() ? "OWNER" : "MEMBER",
        status: invitation.status,
        expiresAt: invitation.expiresAt.toISOString(),
      });
    },
  );
}

export type { FamilyRoutesDependencies };
export { registerFamilyRoutes };
