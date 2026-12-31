// /src/contexts/family-access/family-access.module.ts
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import { requireFamilyMembership } from "../../platform/auth/require-family-membership.middleware.js";
import {
  DeadlockRetryUnitOfWork,
  DirectUnitOfWork,
  type UnitOfWork,
} from "../../platform/db/unit-of-work.js";
import type { EventBus } from "../../platform/events/event-bus.js";
import { AcceptInvitationUseCase } from "./application/commands/accept-invitation.usecase.js";
import { ChangeDefaultCurrencyUseCase } from "./application/commands/change-default-currency.usecase.js";
import { ChangeMemberRoleUseCase } from "./application/commands/change-member-role.usecase.js";
import { CreateFamilyUseCase } from "./application/commands/create-family.usecase.js";
import { DeclineInvitationUseCase } from "./application/commands/decline-invitation.usecase.js";
import { DeleteFamilyUseCase } from "./application/commands/delete-family.usecase.js";
import { InviteMemberUseCase } from "./application/commands/invite-member.usecase.js";
import { MarkAllNotificationsReadUseCase } from "./application/commands/mark-all-notifications-read.usecase.js";
import { MarkNotificationReadUseCase } from "./application/commands/mark-notification-read.usecase.js";
import { RemoveMemberUseCase } from "./application/commands/remove-member.usecase.js";
import { RenameFamilyUseCase } from "./application/commands/rename-family.usecase.js";
import { ReorderMyFamiliesUseCase } from "./application/commands/reorder-my-families.usecase.js";
import { RevokeInvitationUseCase } from "./application/commands/revoke-invitation.usecase.js";
import { CreateInvitationResponseNotificationHandler } from "./application/event-handlers/create-invitation-response-notification.handler.js";
import { GetFamiliesForUserQuery } from "./application/queries/get-families-for-user.query.js";
import { GetFamilyDefaultCurrencyQuery } from "./application/queries/get-family-default-currency.query.js";
import { GetFamilyDeletionImpactQuery } from "./application/queries/get-family-deletion-impact.query.js";
import { GetFamilyInvitationsQuery } from "./application/queries/get-family-invitations.query.js";
import { GetFamilyMembersQuery } from "./application/queries/get-family-members.query.js";
import { GetFamilyMembershipQuery } from "./application/queries/get-family-membership.query.js";
import { GetFamilySettingsQuery } from "./application/queries/get-family-settings.query.js";
import { GetFamilySummariesQuery } from "./application/queries/get-family-summaries.query.js";
import { GetMyNotificationsQuery } from "./application/queries/get-my-notifications.query.js";
import { GetMyPendingInvitationsQuery } from "./application/queries/get-my-pending-invitations.query.js";
import { GetUnreadNotificationsCountQuery } from "./application/queries/get-unread-notifications-count.query.js";
import type { InvitationAccepted } from "./domain/events/invitation-accepted.event.js";
import type { InvitationDeclined } from "./domain/events/invitation-declined.event.js";
import type { FamilyDataStore } from "./domain/ports/family-data-store.port.js";
import type { FamilyFinancialActivityPort } from "./domain/ports/family-financial-activity.port.js";
import type { UserDirectoryPort } from "./domain/ports/user-directory.port.js";
import type { FamilyRepository } from "./domain/repositories/family.repository.js";
import type { InvitationRepository } from "./domain/repositories/invitation.repository.js";
import type { NotificationRepository } from "./domain/repositories/notification.repository.js";
import { registerFamilyRoutes } from "./infrastructure/http/family.routes.js";
import { registerNotificationRoutes } from "./infrastructure/http/notification.routes.js";

interface FamilyAccessModuleDependencies {
  familyRepository: FamilyRepository;
  invitationRepository: InvitationRepository;
  notificationRepository: NotificationRepository;
  userDirectory: UserDirectoryPort;
  eventBus: EventBus;
  unitOfWork?: UnitOfWork;
  financialActivity?: FamilyFinancialActivityPort;
  /** Lo que cada contexto guarda de una familia, en el orden en que se borra. */
  familyDataStores?: readonly FamilyDataStore[];
}

interface FamilyAccessModule {
  useCases: {
    createFamily: CreateFamilyUseCase;
    renameFamily: RenameFamilyUseCase;
    deleteFamily: DeleteFamilyUseCase;
    getFamilyDeletionImpact: GetFamilyDeletionImpactQuery;
    inviteMember: InviteMemberUseCase;
    acceptInvitation: AcceptInvitationUseCase;
    revokeInvitation: RevokeInvitationUseCase;
    removeMember: RemoveMemberUseCase;
    changeMemberRole: ChangeMemberRoleUseCase;
    changeDefaultCurrency: ChangeDefaultCurrencyUseCase;
    reorderMyFamilies: ReorderMyFamiliesUseCase;
    getFamiliesForUser: GetFamiliesForUserQuery;
    getFamilyDefaultCurrency: GetFamilyDefaultCurrencyQuery;
    getFamilyMembership: GetFamilyMembershipQuery;
    getFamilySummaries: GetFamilySummariesQuery;
    getFamilyMembers: GetFamilyMembersQuery;
    getFamilySettings: GetFamilySettingsQuery;
    declineInvitation: DeclineInvitationUseCase;
    getMyPendingInvitations: GetMyPendingInvitationsQuery;
    getFamilyInvitations: GetFamilyInvitationsQuery;
    getMyNotifications: GetMyNotificationsQuery;
    getUnreadNotificationsCount: GetUnreadNotificationsCountQuery;
    markNotificationRead: MarkNotificationReadUseCase;
    markAllNotificationsRead: MarkAllNotificationsReadUseCase;
  };
  registerRoutes(app: FastifyInstance, authenticate: preHandlerHookHandler): void;
}

function buildFamilyAccessModule(deps: FamilyAccessModuleDependencies): FamilyAccessModule {
  const unitOfWork = deps.unitOfWork ?? new DirectUnitOfWork();
  const familyDataStores = deps.familyDataStores ?? [];
  const useCases = {
    createFamily: new CreateFamilyUseCase(deps.familyRepository, deps.eventBus),
    renameFamily: new RenameFamilyUseCase(deps.familyRepository, unitOfWork),
    deleteFamily: new DeleteFamilyUseCase(
      deps.familyRepository,
      familyDataStores,
      // puede cruzarse con quien esté guardando un movimiento de la familia
      new DeadlockRetryUnitOfWork(unitOfWork),
    ),
    getFamilyDeletionImpact: new GetFamilyDeletionImpactQuery(
      deps.familyRepository,
      familyDataStores,
    ),
    inviteMember: new InviteMemberUseCase(
      deps.familyRepository,
      deps.invitationRepository,
      deps.userDirectory,
      deps.eventBus,
    ),
    acceptInvitation: new AcceptInvitationUseCase(
      deps.familyRepository,
      deps.invitationRepository,
      deps.eventBus,
      unitOfWork,
      deps.userDirectory,
    ),
    revokeInvitation: new RevokeInvitationUseCase(deps.familyRepository, deps.invitationRepository),
    removeMember: new RemoveMemberUseCase(deps.familyRepository, deps.eventBus),
    changeMemberRole: new ChangeMemberRoleUseCase(deps.familyRepository, deps.eventBus),
    changeDefaultCurrency: new ChangeDefaultCurrencyUseCase(
      deps.familyRepository,
      deps.financialActivity,
    ),
    reorderMyFamilies: new ReorderMyFamiliesUseCase(deps.familyRepository),
    getFamiliesForUser: new GetFamiliesForUserQuery(deps.familyRepository),
    getFamilyDefaultCurrency: new GetFamilyDefaultCurrencyQuery(deps.familyRepository),
    getFamilyMembership: new GetFamilyMembershipQuery(deps.familyRepository),
    getFamilySummaries: new GetFamilySummariesQuery(deps.familyRepository),
    getFamilyMembers: new GetFamilyMembersQuery(deps.familyRepository, deps.userDirectory),
    getFamilySettings: new GetFamilySettingsQuery(deps.familyRepository, deps.financialActivity),
    declineInvitation: new DeclineInvitationUseCase(
      deps.invitationRepository,
      deps.userDirectory,
      deps.eventBus,
    ),
    getMyPendingInvitations: new GetMyPendingInvitationsQuery(
      deps.familyRepository,
      deps.invitationRepository,
      deps.userDirectory,
    ),
    getFamilyInvitations: new GetFamilyInvitationsQuery(
      deps.familyRepository,
      deps.invitationRepository,
    ),
    getMyNotifications: new GetMyNotificationsQuery(
      deps.familyRepository,
      deps.invitationRepository,
      deps.notificationRepository,
      deps.userDirectory,
    ),
    getUnreadNotificationsCount: new GetUnreadNotificationsCountQuery(
      deps.familyRepository,
      deps.invitationRepository,
      deps.notificationRepository,
      deps.userDirectory,
    ),
    markNotificationRead: new MarkNotificationReadUseCase(
      deps.notificationRepository,
      deps.invitationRepository,
      deps.userDirectory,
    ),
    markAllNotificationsRead: new MarkAllNotificationsReadUseCase(deps.notificationRepository),
  };

  // BG-04: las respuestas a invitaciones generan una notificación para quien invitó
  const responseNotificationHandler = new CreateInvitationResponseNotificationHandler(
    deps.invitationRepository,
    deps.familyRepository,
    deps.notificationRepository,
  );
  deps.eventBus.subscribe<InvitationAccepted>("family-access.invitation-accepted", (event) =>
    responseNotificationHandler.handleAccepted(event),
  );
  deps.eventBus.subscribe<InvitationDeclined>("family-access.invitation-declined", (event) =>
    responseNotificationHandler.handleDeclined(event),
  );

  return {
    useCases,
    registerRoutes(app: FastifyInstance, authenticate: preHandlerHookHandler): void {
      registerFamilyRoutes(app, {
        authenticate,
        requireFamilyMembership: (minRole) =>
          requireFamilyMembership(useCases.getFamilyMembership, minRole),
        createFamilyUseCase: useCases.createFamily,
        renameFamilyUseCase: useCases.renameFamily,
        deleteFamilyUseCase: useCases.deleteFamily,
        getFamilyDeletionImpactQuery: useCases.getFamilyDeletionImpact,
        inviteMemberUseCase: useCases.inviteMember,
        acceptInvitationUseCase: useCases.acceptInvitation,
        revokeInvitationUseCase: useCases.revokeInvitation,
        removeMemberUseCase: useCases.removeMember,
        changeMemberRoleUseCase: useCases.changeMemberRole,
        changeDefaultCurrencyUseCase: useCases.changeDefaultCurrency,
        reorderMyFamiliesUseCase: useCases.reorderMyFamilies,
        getFamiliesForUserQuery: useCases.getFamiliesForUser,
        getFamilyMembersQuery: useCases.getFamilyMembers,
        getFamilyMembershipQuery: useCases.getFamilyMembership,
        getFamilySettingsQuery: useCases.getFamilySettings,
        declineInvitationUseCase: useCases.declineInvitation,
        getMyPendingInvitationsQuery: useCases.getMyPendingInvitations,
        getFamilyInvitationsQuery: useCases.getFamilyInvitations,
        userDirectory: deps.userDirectory,
      });
      registerNotificationRoutes(app, {
        authenticate,
        getMyNotificationsQuery: useCases.getMyNotifications,
        getUnreadNotificationsCountQuery: useCases.getUnreadNotificationsCount,
        markNotificationReadUseCase: useCases.markNotificationRead,
        markAllNotificationsReadUseCase: useCases.markAllNotificationsRead,
      });
    },
  };
}

export type { FamilyAccessModule, FamilyAccessModuleDependencies };
export { buildFamilyAccessModule };
