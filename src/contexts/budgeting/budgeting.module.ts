// src/contexts/budgeting/budgeting.module.ts
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import { requireFamilyMembership } from "../../platform/auth/require-family-membership.middleware.js";
import type { EventBus } from "../../platform/events/event-bus.js";
import type { GetFamilyDefaultCurrencyQuery } from "../family-access/application/queries/get-family-default-currency.query.js";
import type { GetFamilyMembershipQuery } from "../family-access/application/queries/get-family-membership.query.js";
import type { FamilyRepository } from "../family-access/domain/repositories/family.repository.js";
import type { GetCategoriesQuery } from "../financial-tracking/application/queries/get-categories.query.js";
import type { CategoryDeleted } from "../financial-tracking/domain/events/category-deleted.event.js";
import { ChangeBudgetAmountUseCase } from "./application/commands/change-budget-amount.usecase.js";
import { CopyPreviousMonthBudgetsUseCase } from "./application/commands/copy-previous-month-budgets.usecase.js";
import { CreateBudgetUseCase } from "./application/commands/create-budget.usecase.js";
import { DeleteBudgetUseCase } from "./application/commands/delete-budget.usecase.js";
import { OnCategoryDeletedEventHandler } from "./application/event-handlers/on-category-deleted.event-handler.js";
import { GetBudgetsQuery } from "./application/queries/get-budgets.query.js";
import type { BudgetRepository } from "./domain/repositories/budget.repository.js";
import { registerBudgetingRoutes } from "./infrastructure/http/budgeting.routes.js";

interface BudgetingModuleDependencies {
  familyRepository: FamilyRepository;
  budgetRepository: BudgetRepository;
  getCategoriesQuery: GetCategoriesQuery;
  eventBus: EventBus;
}

interface BudgetingModule {
  registerRoutes(app: FastifyInstance, authenticate: preHandlerHookHandler): void;
}

function buildBudgetingModule(
  deps: BudgetingModuleDependencies,
  getFamilyMembershipQuery: GetFamilyMembershipQuery,
  getFamilyDefaultCurrencyQuery: GetFamilyDefaultCurrencyQuery,
): BudgetingModule {
  const createBudgetUseCase = new CreateBudgetUseCase(
    deps.familyRepository,
    deps.getCategoriesQuery,
    deps.budgetRepository,
    deps.eventBus,
  );
  const changeBudgetAmountUseCase = new ChangeBudgetAmountUseCase(
    deps.budgetRepository,
    getFamilyDefaultCurrencyQuery,
  );
  const deleteBudgetUseCase = new DeleteBudgetUseCase(deps.budgetRepository);
  const copyPreviousMonthBudgetsUseCase = new CopyPreviousMonthBudgetsUseCase(
    deps.budgetRepository,
    deps.getCategoriesQuery,
    getFamilyDefaultCurrencyQuery,
    deps.eventBus,
  );
  const getBudgetsQuery = new GetBudgetsQuery(deps.budgetRepository);

  const categoryDeletedHandler = new OnCategoryDeletedEventHandler(deps.budgetRepository);
  deps.eventBus.subscribe<CategoryDeleted>("financial-tracking.category-deleted", (event) =>
    categoryDeletedHandler.handle(event),
  );

  return {
    registerRoutes(app, authenticate): void {
      registerBudgetingRoutes(app, {
        authenticate,
        requireFamilyMembership: (minRole) =>
          requireFamilyMembership(getFamilyMembershipQuery, minRole),
        getFamilyDefaultCurrencyQuery,
        createBudgetUseCase,
        changeBudgetAmountUseCase,
        deleteBudgetUseCase,
        copyPreviousMonthBudgetsUseCase,
        getBudgetsQuery,
      });
    },
  };
}

export type { BudgetingModule, BudgetingModuleDependencies };
export { buildBudgetingModule };
