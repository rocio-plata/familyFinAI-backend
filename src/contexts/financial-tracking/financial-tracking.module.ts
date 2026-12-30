// src/contexts/financial-tracking/financial-tracking.module.ts
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import { requireFamilyMembership } from "../../platform/auth/require-family-membership.middleware.js";
import type { UnitOfWork } from "../../platform/db/unit-of-work.js";
import type { EventBus } from "../../platform/events/event-bus.js";
import type { GetFamilyDefaultCurrencyQuery } from "../family-access/application/queries/get-family-default-currency.query.js";
import type { GetFamilyMembershipQuery } from "../family-access/application/queries/get-family-membership.query.js";
import type { GetFamilySummariesQuery } from "../family-access/application/queries/get-family-summaries.query.js";
import type { FamilyCreated } from "../family-access/domain/events/family-created.event.js";
import type { InvitationAccepted } from "../family-access/domain/events/invitation-accepted.event.js";
import type { MemberRemoved } from "../family-access/domain/events/member-removed.event.js";
import { AddTagToCategoryUseCase } from "./application/commands/add-tag-to-category.usecase.js";
import { CreateCategoryUseCase } from "./application/commands/create-category.usecase.js";
import { CreateDefaultPaymentMethodsUseCase } from "./application/commands/create-default-payment-methods.usecase.js";
import { CreateFinancialItemUseCase } from "./application/commands/create-financial-item.usecase.js";
import { CreatePaymentMethodUseCase } from "./application/commands/create-payment-method.usecase.js";
import { CreateTransferUseCase } from "./application/commands/create-transfer.usecase.js";
import { DeleteCategoryUseCase } from "./application/commands/delete-category.usecase.js";
import { DeleteFinancialItemUseCase } from "./application/commands/delete-financial-item.usecase.js";
import { DeletePaymentMethodUseCase } from "./application/commands/delete-payment-method.usecase.js";
import { DeleteTagUseCase } from "./application/commands/delete-tag.usecase.js";
import { DeleteTransferUseCase } from "./application/commands/delete-transfer.usecase.js";
import { DeprecateCategoryUseCase } from "./application/commands/deprecate-category.usecase.js";
import { DeprecatePaymentMethodUseCase } from "./application/commands/deprecate-payment-method.usecase.js";
import { DeprecateTagUseCase } from "./application/commands/deprecate-tag.usecase.js";
import { ReactivateCategoryUseCase } from "./application/commands/reactivate-category.usecase.js";
import { ReactivatePaymentMethodUseCase } from "./application/commands/reactivate-payment-method.usecase.js";
import { ReactivateTagUseCase } from "./application/commands/reactivate-tag.usecase.js";
import { ReclassifyFinancialItemUseCase } from "./application/commands/reclassify-financial-item.usecase.js";
import { RenamePaymentMethodUseCase } from "./application/commands/rename-payment-method.usecase.js";
import { RenameTagUseCase } from "./application/commands/rename-tag.usecase.js";
import { ReorderCategoriesUseCase } from "./application/commands/reorder-categories.usecase.js";
import { ReorderCategoryTagsUseCase } from "./application/commands/reorder-category-tags.usecase.js";
import { SetDefaultPaymentMethodUseCase } from "./application/commands/set-default-payment-method.usecase.js";
import { SetInitialPaymentMethodPreferenceUseCase } from "./application/commands/set-initial-payment-method-preference.usecase.js";
import { UpdateCategoryUseCase } from "./application/commands/update-category.usecase.js";
import { UpdateFinancialItemUseCase } from "./application/commands/update-financial-item.usecase.js";
import { UpdateTransferUseCase } from "./application/commands/update-transfer.usecase.js";
import { CreateDefaultCategoriesOnFamilyCreatedEventHandler } from "./application/event-handlers/create-default-categories-on-family-created.event-handler.js";
import { OnFamilyCreatedHandler } from "./application/event-handlers/on-family-created.handler.js";
import { OnInvitationAcceptedHandler } from "./application/event-handlers/on-invitation-accepted.handler.js";
import { OnMemberRemovedHandler } from "./application/event-handlers/on-member-removed.handler.js";
import { GetCategoriesQuery } from "./application/queries/get-categories.query.js";
import { GetDefaultPaymentMethodQuery } from "./application/queries/get-default-payment-method.query.js";
import { GetFinancialItemQuery } from "./application/queries/get-financial-item.query.js";
import { GetFinancialItemsQuery } from "./application/queries/get-financial-items.query.js";
import { GetLatestTransferQuery } from "./application/queries/get-latest-transfer.query.js";
import { GetPaymentMethodsQuery } from "./application/queries/get-payment-methods.query.js";
import { GetTransferQuery } from "./application/queries/get-transfer.query.js";
import { GetTransferLinksQuery } from "./application/queries/get-transfer-links.query.js";
import { TransferPartWriter } from "./application/transfer-part-writer.js";
import type { CategoryRepository } from "./domain/repositories/category.repository.js";
import type { FinancialItemRepository } from "./domain/repositories/financial-item.repository.js";
import type { PaymentMethodRepository } from "./domain/repositories/payment-method.repository.js";
import type { TransferRepository } from "./domain/repositories/transfer.repository.js";
import type { UserPaymentMethodPreferenceRepository } from "./domain/repositories/user-payment-method-preference.repository.js";
import { CategoryDeletionService } from "./domain/services/category-deletion.service.js";
import { PaymentMethodDeletionService } from "./domain/services/payment-method-deletion.service.js";
import { TagDeletionService } from "./domain/services/tag-deletion.service.js";
import { registerFinancialTrackingRoutes } from "./infrastructure/http/financial-tracking.routes.js";
import { registerTransferRoutes } from "./infrastructure/http/transfer.routes.js";

interface FinancialTrackingModuleDependencies {
  categoryRepository: CategoryRepository;
  financialItemRepository: FinancialItemRepository;
  paymentMethodRepository: PaymentMethodRepository;
  preferenceRepository: UserPaymentMethodPreferenceRepository;
  transferRepository: TransferRepository;
  unitOfWork: UnitOfWork;
  eventBus: EventBus;
}

interface FinancialTrackingModule {
  useCases: {
    addTagToCategory: AddTagToCategoryUseCase;
    createCategory: CreateCategoryUseCase;
    createFinancialItem: CreateFinancialItemUseCase;
    createPaymentMethod: CreatePaymentMethodUseCase;
    createTransfer: CreateTransferUseCase;
    deletePaymentMethod: DeletePaymentMethodUseCase;
    deprecatePaymentMethod: DeprecatePaymentMethodUseCase;
    reactivatePaymentMethod: ReactivatePaymentMethodUseCase;
    deleteCategory: DeleteCategoryUseCase;
    deleteFinancialItem: DeleteFinancialItemUseCase;
    deleteTag: DeleteTagUseCase;
    deleteTransfer: DeleteTransferUseCase;
    deprecateCategory: DeprecateCategoryUseCase;
    deprecateTag: DeprecateTagUseCase;
    getCategories: GetCategoriesQuery;
    getDefaultPaymentMethod: GetDefaultPaymentMethodQuery;
    getFinancialItem: GetFinancialItemQuery;
    getFinancialItems: GetFinancialItemsQuery;
    getPaymentMethods: GetPaymentMethodsQuery;
    getTransfer: GetTransferQuery;
    getLatestTransfer: GetLatestTransferQuery;
    getTransferLinks: GetTransferLinksQuery;
    updateCategory: UpdateCategoryUseCase;
    renameTag: RenameTagUseCase;
    reclassifyFinancialItem: ReclassifyFinancialItemUseCase;
    reactivateCategory: ReactivateCategoryUseCase;
    reactivateTag: ReactivateTagUseCase;
    reorderCategories: ReorderCategoriesUseCase;
    reorderCategoryTags: ReorderCategoryTagsUseCase;
    updateFinancialItem: UpdateFinancialItemUseCase;
    updateTransfer: UpdateTransferUseCase;
    renamePaymentMethod: RenamePaymentMethodUseCase;
    setDefaultPaymentMethod: SetDefaultPaymentMethodUseCase;
  };
  registerRoutes(app: FastifyInstance, authenticate: preHandlerHookHandler): void;
}

function buildFinancialTrackingModule(
  deps: FinancialTrackingModuleDependencies,
  getFamilyMembershipQuery: GetFamilyMembershipQuery,
  getFamilyDefaultCurrencyQuery: GetFamilyDefaultCurrencyQuery,
  getFamilySummariesQuery: GetFamilySummariesQuery,
): FinancialTrackingModule {
  const transferPartWriter = new TransferPartWriter(
    deps.transferRepository,
    getFamilySummariesQuery,
    deps.unitOfWork,
  );
  const useCases = {
    addTagToCategory: new AddTagToCategoryUseCase(deps.categoryRepository, deps.eventBus),
    createCategory: new CreateCategoryUseCase(
      deps.categoryRepository,
      getFamilyMembershipQuery,
      deps.eventBus,
    ),
    createFinancialItem: new CreateFinancialItemUseCase(
      deps.financialItemRepository,
      deps.categoryRepository,
      deps.eventBus,
      deps.paymentMethodRepository,
      deps.preferenceRepository,
      getFamilyDefaultCurrencyQuery,
    ),
    createPaymentMethod: new CreatePaymentMethodUseCase(
      deps.paymentMethodRepository,
      getFamilyMembershipQuery,
    ),
    createTransfer: new CreateTransferUseCase(
      deps.transferRepository,
      deps.financialItemRepository,
      deps.categoryRepository,
      deps.paymentMethodRepository,
      getFamilySummariesQuery,
      deps.unitOfWork,
      deps.eventBus,
    ),
    deletePaymentMethod: new DeletePaymentMethodUseCase(
      deps.paymentMethodRepository,
      deps.preferenceRepository,
      new PaymentMethodDeletionService(deps.financialItemRepository),
      getFamilyMembershipQuery,
    ),
    deprecatePaymentMethod: new DeprecatePaymentMethodUseCase(
      deps.paymentMethodRepository,
      deps.preferenceRepository,
      getFamilyMembershipQuery,
    ),
    reactivatePaymentMethod: new ReactivatePaymentMethodUseCase(
      deps.paymentMethodRepository,
      getFamilyMembershipQuery,
    ),
    deleteCategory: new DeleteCategoryUseCase(
      deps.categoryRepository,
      new CategoryDeletionService(deps.financialItemRepository),
      getFamilyMembershipQuery,
      deps.eventBus,
    ),
    deleteFinancialItem: new DeleteFinancialItemUseCase(
      deps.financialItemRepository,
      deps.eventBus,
      transferPartWriter,
    ),
    deleteTransfer: new DeleteTransferUseCase(
      deps.transferRepository,
      deps.financialItemRepository,
      getFamilySummariesQuery,
      deps.unitOfWork,
      deps.eventBus,
    ),
    updateTransfer: new UpdateTransferUseCase(
      deps.transferRepository,
      deps.financialItemRepository,
      deps.categoryRepository,
      deps.paymentMethodRepository,
      getFamilySummariesQuery,
      deps.unitOfWork,
      deps.eventBus,
    ),
    deleteTag: new DeleteTagUseCase(
      deps.categoryRepository,
      new TagDeletionService(deps.financialItemRepository),
      getFamilyMembershipQuery,
    ),
    deprecateCategory: new DeprecateCategoryUseCase(
      deps.categoryRepository,
      getFamilyMembershipQuery,
      deps.eventBus,
    ),
    deprecateTag: new DeprecateTagUseCase(
      deps.categoryRepository,
      getFamilyMembershipQuery,
      deps.eventBus,
    ),
    getCategories: new GetCategoriesQuery(deps.categoryRepository),
    getDefaultPaymentMethod: new GetDefaultPaymentMethodQuery(
      deps.preferenceRepository,
      deps.paymentMethodRepository,
    ),
    getFinancialItem: new GetFinancialItemQuery(deps.financialItemRepository),
    getFinancialItems: new GetFinancialItemsQuery(deps.financialItemRepository),
    getPaymentMethods: new GetPaymentMethodsQuery(deps.paymentMethodRepository),
    getTransfer: new GetTransferQuery(
      deps.transferRepository,
      deps.financialItemRepository,
      getFamilySummariesQuery,
    ),
    getLatestTransfer: new GetLatestTransferQuery(
      deps.transferRepository,
      deps.financialItemRepository,
      getFamilySummariesQuery,
    ),
    getTransferLinks: new GetTransferLinksQuery(deps.transferRepository, getFamilySummariesQuery),
    updateCategory: new UpdateCategoryUseCase(deps.categoryRepository, getFamilyMembershipQuery),
    renameTag: new RenameTagUseCase(deps.categoryRepository, getFamilyMembershipQuery),
    reclassifyFinancialItem: new ReclassifyFinancialItemUseCase(
      deps.financialItemRepository,
      deps.categoryRepository,
      deps.eventBus,
      transferPartWriter,
    ),
    reactivateCategory: new ReactivateCategoryUseCase(
      deps.categoryRepository,
      getFamilyMembershipQuery,
      deps.eventBus,
    ),
    reactivateTag: new ReactivateTagUseCase(
      deps.categoryRepository,
      getFamilyMembershipQuery,
      deps.eventBus,
    ),
    reorderCategories: new ReorderCategoriesUseCase(
      deps.categoryRepository,
      getFamilyMembershipQuery,
    ),
    reorderCategoryTags: new ReorderCategoryTagsUseCase(deps.categoryRepository),
    updateFinancialItem: new UpdateFinancialItemUseCase(
      deps.financialItemRepository,
      deps.eventBus,
      deps.paymentMethodRepository,
      transferPartWriter,
      getFamilyDefaultCurrencyQuery,
    ),
    renamePaymentMethod: new RenamePaymentMethodUseCase(
      deps.paymentMethodRepository,
      getFamilyMembershipQuery,
    ),
    setDefaultPaymentMethod: new SetDefaultPaymentMethodUseCase(
      deps.paymentMethodRepository,
      deps.preferenceRepository,
      getFamilyMembershipQuery,
    ),
  };

  const createDefaultCategoriesHandler = new CreateDefaultCategoriesOnFamilyCreatedEventHandler(
    deps.categoryRepository,
    deps.eventBus,
  );
  deps.eventBus.subscribe<FamilyCreated>("family-access.family-created", (event) =>
    createDefaultCategoriesHandler.handle(event),
  );

  const onFamilyCreatedHandler = new OnFamilyCreatedHandler(
    new CreateDefaultPaymentMethodsUseCase(deps.paymentMethodRepository, deps.preferenceRepository),
  );
  deps.eventBus.subscribe<FamilyCreated>("family-access.family-created", (event) =>
    onFamilyCreatedHandler.handle(event),
  );

  const onInvitationAcceptedHandler = new OnInvitationAcceptedHandler(
    new SetInitialPaymentMethodPreferenceUseCase(
      deps.paymentMethodRepository,
      deps.preferenceRepository,
    ),
  );
  deps.eventBus.subscribe<InvitationAccepted>("family-access.invitation-accepted", (event) =>
    onInvitationAcceptedHandler.handle(event),
  );

  const onMemberRemovedHandler = new OnMemberRemovedHandler(deps.preferenceRepository);
  deps.eventBus.subscribe<MemberRemoved>("family-access.member-removed", (event) =>
    onMemberRemovedHandler.handle(event),
  );

  return {
    useCases,
    registerRoutes(app: FastifyInstance, authenticate: preHandlerHookHandler): void {
      registerFinancialTrackingRoutes(app, {
        authenticate,
        addTagToCategoryUseCase: useCases.addTagToCategory,
        createPaymentMethodUseCase: useCases.createPaymentMethod,
        deletePaymentMethodUseCase: useCases.deletePaymentMethod,
        deprecatePaymentMethodUseCase: useCases.deprecatePaymentMethod,
        reactivatePaymentMethodUseCase: useCases.reactivatePaymentMethod,
        createCategoryUseCase: useCases.createCategory,
        createFinancialItemUseCase: useCases.createFinancialItem,
        deleteCategoryUseCase: useCases.deleteCategory,
        deleteFinancialItemUseCase: useCases.deleteFinancialItem,
        deleteTagUseCase: useCases.deleteTag,
        deprecateCategoryUseCase: useCases.deprecateCategory,
        deprecateTagUseCase: useCases.deprecateTag,
        getCategoriesQuery: useCases.getCategories,
        getFinancialItemQuery: useCases.getFinancialItem,
        getFinancialItemsQuery: useCases.getFinancialItems,
        getPaymentMethodsQuery: useCases.getPaymentMethods,
        getTransferLinksQuery: useCases.getTransferLinks,
        getDefaultPaymentMethodQuery: useCases.getDefaultPaymentMethod,
        updateCategoryUseCase: useCases.updateCategory,
        renameTagUseCase: useCases.renameTag,
        reclassifyFinancialItemUseCase: useCases.reclassifyFinancialItem,
        reactivateCategoryUseCase: useCases.reactivateCategory,
        reactivateTagUseCase: useCases.reactivateTag,
        reorderCategoriesUseCase: useCases.reorderCategories,
        reorderCategoryTagsUseCase: useCases.reorderCategoryTags,
        renamePaymentMethodUseCase: useCases.renamePaymentMethod,
        setDefaultPaymentMethodUseCase: useCases.setDefaultPaymentMethod,
        updateFinancialItemUseCase: useCases.updateFinancialItem,
        requireFamilyMembership: (minRole) =>
          requireFamilyMembership(getFamilyMembershipQuery, minRole),
        getFamilyDefaultCurrencyQuery,
      });
      registerTransferRoutes(app, {
        authenticate,
        requireFamilyMembership: () => requireFamilyMembership(getFamilyMembershipQuery),
        createTransferUseCase: useCases.createTransfer,
        updateTransferUseCase: useCases.updateTransfer,
        deleteTransferUseCase: useCases.deleteTransfer,
        getTransferQuery: useCases.getTransfer,
        getLatestTransferQuery: useCases.getLatestTransfer,
        getTransferLinksQuery: useCases.getTransferLinks,
      });
    },
  };
}

export type { FinancialTrackingModule, FinancialTrackingModuleDependencies };
export { buildFinancialTrackingModule };
