// /src/platform/app.ts
import Fastify, { type FastifyInstance } from "fastify";
import {
  type AiAssistanceModuleDependencies,
  buildAiAssistanceModule,
} from "../contexts/ai-assistance/ai-assistance.module.js";
import { GetBudgetsQuery } from "../contexts/budgeting/application/queries/get-budgets.query.js";
import {
  type BudgetingModuleDependencies,
  buildBudgetingModule,
} from "../contexts/budgeting/budgeting.module.js";
import {
  buildFamilyAccessModule,
  type FamilyAccessModuleDependencies,
} from "../contexts/family-access/family-access.module.js";
import {
  buildFinancialTrackingModule,
  type FinancialTrackingModuleDependencies,
} from "../contexts/financial-tracking/financial-tracking.module.js";
import {
  buildIdentityModule,
  type IdentityModuleDependencies,
} from "../contexts/identity/identity.module.js";
import { registerIdentityRoutes } from "../contexts/identity/infrastructure/http/identity.routes.js";
import {
  buildReportingModule,
  type ReportingModuleDependencies,
} from "../contexts/reporting/reporting.module.js";
import { buildAuthModule } from "./auth/auth.module.js";
import { authenticate } from "./auth/authenticate.middleware.js";
import type { JwtSigner } from "./auth/jwt-signer.js";
import { registerWebSessionRoutes } from "./auth/web-session.routes.js";
import { registerErrorHandler } from "./http/error-handler.js";
import { registerInputLimits } from "./http/input-limits.js";
import { registerLocalSwaggerRoutes } from "./http/local-swagger.js";
import { type RateLimits, registerRateLimits } from "./http/rate-limits.js";
import { registerSecurityHeaders } from "./http/security-headers.js";
import { RegisterUserWithPersonalFamilyWorkflow } from "./workflows/register-user-with-personal-family.workflow.js";

interface AppDependencies {
  jwtService: JwtSigner;
  familyAccess: FamilyAccessModuleDependencies;
  identity: IdentityModuleDependencies;
  financialTracking?: FinancialTrackingModuleDependencies;
  reporting?: ReportingModuleDependencies;
  budgeting?: BudgetingModuleDependencies;
  aiAssistance?: Pick<
    AiAssistanceModuleDependencies,
    | "suggestionRepository"
    | "merchantCategoryHistoryRepository"
    | "eventBus"
    | "aiUsageRepository"
    | "llmClient"
    | "receiptLlmClient"
    | "assistantLlmClient"
  >;
  logLevel?: string;
  logStream?: { write(line: string): void };
  rateLimits?: RateLimits;
}

function buildApp(dependencies: AppDependencies): FastifyInstance {
  const app = Fastify({
    logger: {
      level: dependencies.logLevel ?? "info",
      ...(dependencies.logStream ? { stream: dependencies.logStream } : {}),
    },
  });

  registerErrorHandler(app);
  registerSecurityHeaders(app);
  registerLocalSwaggerRoutes(app);
  registerInputLimits(app);
  if (dependencies.rateLimits) registerRateLimits(app, dependencies.rateLimits);

  const familyAccessModule = buildFamilyAccessModule(dependencies.familyAccess);
  const identityModule = buildIdentityModule(dependencies.identity);
  const financialTrackingModule = dependencies.financialTracking
    ? buildFinancialTrackingModule(
        dependencies.financialTracking,
        familyAccessModule.useCases.getFamilyMembership,
        familyAccessModule.useCases.getFamilyDefaultCurrency,
        familyAccessModule.useCases.getFamilySummaries,
      )
    : null;
  const reportingModule =
    dependencies.reporting && financialTrackingModule
      ? buildReportingModule(
          {
            ...dependencies.reporting,
            getPaymentMethodsQuery: financialTrackingModule.useCases.getPaymentMethods,
          },
          familyAccessModule.useCases.getFamilyMembership,
        )
      : null;
  const budgetingModule =
    dependencies.budgeting && financialTrackingModule
      ? buildBudgetingModule(
          dependencies.budgeting,
          familyAccessModule.useCases.getFamilyMembership,
          familyAccessModule.useCases.getFamilyDefaultCurrency,
        )
      : null;
  const aiAssistanceModule =
    dependencies.aiAssistance && financialTrackingModule
      ? buildAiAssistanceModule({
          ...dependencies.aiAssistance,
          getCategoriesQuery: financialTrackingModule.useCases.getCategories,
          getFamilyMembershipQuery: familyAccessModule.useCases.getFamilyMembership,
          getFamilyDefaultCurrencyQuery: familyAccessModule.useCases.getFamilyDefaultCurrency,
          getFamiliesForUserQuery: familyAccessModule.useCases.getFamiliesForUser,
          createFinancialItemUseCase: financialTrackingModule.useCases.createFinancialItem,
          getFinancialItemQuery: financialTrackingModule.useCases.getFinancialItem,
          createTransferUseCase: financialTrackingModule.useCases.createTransfer,
          getTransferQuery: financialTrackingModule.useCases.getTransfer,
          getTransferLinksQuery: financialTrackingModule.useCases.getTransferLinks,
          getFinancialItemsQuery: financialTrackingModule.useCases.getFinancialItems,
          getPaymentMethodsQuery: financialTrackingModule.useCases.getPaymentMethods,
          getFamilyMembersQuery: familyAccessModule.useCases.getFamilyMembers,
          getBudgetsQuery: dependencies.budgeting
            ? new GetBudgetsQuery(dependencies.budgeting.budgetRepository)
            : undefined,
        })
      : null;
  const authenticateRequest = authenticate(
    dependencies.jwtService,
    dependencies.identity.tokenService,
  );
  const authModule = buildAuthModule({
    tokenService: dependencies.identity.tokenService,
    authenticate: authenticateRequest,
  });

  // capa de composición: el workflow conoce ambos contextos, ninguno de los dos se conoce entre sí
  const registerWorkflow = new RegisterUserWithPersonalFamilyWorkflow(
    identityModule.useCases.registerUser,
    familyAccessModule.useCases.createFamily,
  );
  // dentro de after(): así los límites ya están cargados cuando se declara cada ruta
  app.after(() => {
    if (dependencies.rateLimits) {
      app.setNotFoundHandler({ preHandler: app.rateLimit() }, (request, reply) =>
        reply.code(404).send({
          error: "HTTP.ROUTE_NOT_FOUND",
          message: `Route ${request.method}:${request.url} not found`,
        }),
      );
    }

    app.get("/health", async () => {
      return { status: "ok", timestamp: new Date().toISOString() };
    });

    registerIdentityRoutes(app, {
      registerWorkflow,
      loginUseCase: identityModule.useCases.login,
      getUserProfileQuery: identityModule.useCases.getUserProfile,
      changePasswordUseCase: identityModule.useCases.changePassword,
      updateDisplayNameUseCase: identityModule.useCases.updateDisplayName,
      authenticate: authenticateRequest,
    });

    authModule.registerRoutes(app);
    registerWebSessionRoutes(app, {
      tokenService: dependencies.identity.tokenService,
      registerWorkflow,
      loginUseCase: identityModule.useCases.login,
    });
    familyAccessModule.registerRoutes(app, authenticateRequest);
    financialTrackingModule?.registerRoutes(app, authenticateRequest);
    reportingModule?.registerRoutes(app, authenticateRequest);
    budgetingModule?.registerRoutes(app, authenticateRequest);
    aiAssistanceModule?.registerRoutes(app, authenticateRequest);
  });

  return app;
}

export type { AppDependencies };
export { buildApp };
