// src/contexts/ai-assistance/ai-assistance.module.ts
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import { requireFamilyMembership } from "../../platform/auth/require-family-membership.middleware.js";
import type { EventBus } from "../../platform/events/event-bus.js";
import type { GetBudgetsQuery } from "../budgeting/application/queries/get-budgets.query.js";
import type { GetFamiliesForUserQuery } from "../family-access/application/queries/get-families-for-user.query.js";
import type { GetFamilyDefaultCurrencyQuery } from "../family-access/application/queries/get-family-default-currency.query.js";
import type { GetFamilyMembersQuery } from "../family-access/application/queries/get-family-members.query.js";
import type { GetFamilyMembershipQuery } from "../family-access/application/queries/get-family-membership.query.js";
import type { CreateFinancialItemUseCase } from "../financial-tracking/application/commands/create-financial-item.usecase.js";
import type { CreateTransferUseCase } from "../financial-tracking/application/commands/create-transfer.usecase.js";
import type { GetCategoriesQuery } from "../financial-tracking/application/queries/get-categories.query.js";
import type { GetFinancialItemQuery } from "../financial-tracking/application/queries/get-financial-item.query.js";
import type { GetFinancialItemsQuery } from "../financial-tracking/application/queries/get-financial-items.query.js";
import type { GetPaymentMethodsQuery } from "../financial-tracking/application/queries/get-payment-methods.query.js";
import type { GetTransferQuery } from "../financial-tracking/application/queries/get-transfer.query.js";
import type { GetTransferLinksQuery } from "../financial-tracking/application/queries/get-transfer-links.query.js";
import { AskFinancialQuestionUseCase } from "./application/commands/ask-financial-question.usecase.js";
import { ConfirmSuggestionUseCase } from "./application/commands/confirm-suggestion.usecase.js";
import { DiscardSuggestionUseCase } from "./application/commands/discard-suggestion.usecase.js";
import { ParseNaturalLanguageExpenseUseCase } from "./application/commands/parse-natural-language-expense.usecase.js";
import { ScanReceiptUseCase } from "./application/commands/scan-receipt.usecase.js";
import { GetPendingSuggestionsQuery } from "./application/queries/get-pending-suggestions.query.js";
import { AI_USAGE_TIMEZONE, AiUsagePolicy } from "./application/services/ai-usage-policy.js";
import type { ExpenseParsingCatalogPort } from "./domain/ports/expense-parsing-catalog.port.js";
import type { FinancialQuestionModelPort } from "./domain/ports/financial-question-model.port.js";
import type { NaturalLanguageParserPort } from "./domain/ports/natural-language-parser.port.js";
import type { ReceiptScannerPort } from "./domain/ports/receipt-scanner.port.js";
import type { AiUsageRepository } from "./domain/repositories/ai-usage.repository.js";
import type { MerchantCategoryHistoryRepository } from "./domain/repositories/merchant-category-history.repository.js";
import type { SuggestionRepository } from "./domain/repositories/suggestion.repository.js";
import { FinancialDataAssistantAdapter } from "./infrastructure/adapters/assistant-data.adapter.js";
import { FamilyAccessUserFamilies } from "./infrastructure/adapters/family-access-user-families.adapter.js";
import { FinancialTrackingExpenseParsingCatalog } from "./infrastructure/adapters/financial-tracking-expense-parsing-catalog.adapter.js";
import { registerAiAssistanceRoutes } from "./infrastructure/http/ai-assistance.routes.js";
import { FakeFinancialQuestionModel } from "./infrastructure/providers/fake-financial-question-model.adapter.js";
import { FakeNaturalLanguageParser } from "./infrastructure/providers/fake-natural-language-parser.adapter.js";
import { FakeReceiptScanner } from "./infrastructure/providers/fake-receipt-scanner.adapter.js";
import type { LlmClient } from "./infrastructure/providers/llm/llm-client.js";
import { LlmFinancialQuestionModel } from "./infrastructure/providers/llm-financial-question-model.adapter.js";
import { LlmNaturalLanguageParser } from "./infrastructure/providers/llm-natural-language-parser.adapter.js";
import { LlmReceiptScanner } from "./infrastructure/providers/llm-receipt-scanner.adapter.js";

interface AiAssistanceModuleDependencies {
  suggestionRepository: SuggestionRepository;
  merchantCategoryHistoryRepository: MerchantCategoryHistoryRepository;
  eventBus: EventBus;
  getCategoriesQuery: GetCategoriesQuery;
  getFamilyMembershipQuery: GetFamilyMembershipQuery;
  getFamilyDefaultCurrencyQuery: GetFamilyDefaultCurrencyQuery;
  getFamiliesForUserQuery: GetFamiliesForUserQuery;
  createFinancialItemUseCase: CreateFinancialItemUseCase;
  getFinancialItemQuery: GetFinancialItemQuery;
  createTransferUseCase: CreateTransferUseCase;
  getTransferQuery: GetTransferQuery;
  getTransferLinksQuery: GetTransferLinksQuery;
  /** Lecturas del Asistente: sus cifras salen de los movimientos, no de acumulados. */
  getFinancialItemsQuery: GetFinancialItemsQuery;
  getPaymentMethodsQuery: GetPaymentMethodsQuery;
  getFamilyMembersQuery: GetFamilyMembersQuery;
  getBudgetsQuery?: GetBudgetsQuery | undefined;
  aiUsageRepository?: AiUsageRepository;
  /** Texto. Sin cliente se usa el parser determinista (`AI_PROVIDER=fake`). */
  llmClient?: LlmClient | undefined;
  /** Recibos. Sin cliente se usa el escáner determinista (`AI_RECEIPT_PROVIDER=fake`). */
  receiptLlmClient?: LlmClient | undefined;
  /** Asistente. Sin cliente se usa el modelo determinista (`AI_ASSISTANT_PROVIDER=fake`). */
  assistantLlmClient?: LlmClient | undefined;
}

interface AiAssistanceModule {
  useCases: {
    parseNaturalLanguageExpense: ParseNaturalLanguageExpenseUseCase;
    scanReceipt: ScanReceiptUseCase;
    confirmSuggestion: ConfirmSuggestionUseCase;
    discardSuggestion: DiscardSuggestionUseCase;
    getPendingSuggestions: GetPendingSuggestionsQuery;
    askFinancialQuestion: AskFinancialQuestionUseCase;
  };
  registerRoutes(app: FastifyInstance, authenticate: preHandlerHookHandler): void;
}

function buildAiAssistanceModule(deps: AiAssistanceModuleDependencies): AiAssistanceModule {
  const catalog = new FinancialTrackingExpenseParsingCatalog(
    deps.getCategoriesQuery,
    deps.getFamilyDefaultCurrencyQuery,
  );
  const userFamilies = new FamilyAccessUserFamilies(deps.getFamiliesForUserQuery);
  const parser = buildNaturalLanguageParser(deps, catalog);
  const scanner = buildReceiptScanner(deps, catalog);
  const usagePolicy = deps.aiUsageRepository
    ? new AiUsagePolicy(deps.aiUsageRepository)
    : undefined;
  const useCases = {
    parseNaturalLanguageExpense: new ParseNaturalLanguageExpenseUseCase(
      parser,
      deps.suggestionRepository,
      deps.eventBus,
      usagePolicy,
      userFamilies,
    ),
    scanReceipt: new ScanReceiptUseCase(
      scanner,
      deps.merchantCategoryHistoryRepository,
      catalog,
      deps.suggestionRepository,
      deps.eventBus,
      usagePolicy,
    ),
    confirmSuggestion: new ConfirmSuggestionUseCase(
      deps.suggestionRepository,
      deps.createFinancialItemUseCase,
      deps.getFinancialItemQuery,
      deps.merchantCategoryHistoryRepository,
      deps.eventBus,
      deps.createTransferUseCase,
      deps.getTransferQuery,
    ),
    discardSuggestion: new DiscardSuggestionUseCase(deps.suggestionRepository, deps.eventBus),
    getPendingSuggestions: new GetPendingSuggestionsQuery(deps.suggestionRepository, userFamilies),
    askFinancialQuestion: new AskFinancialQuestionUseCase(
      new FinancialDataAssistantAdapter({
        getCategoriesQuery: deps.getCategoriesQuery,
        getPaymentMethodsQuery: deps.getPaymentMethodsQuery,
        getFamilyMembersQuery: deps.getFamilyMembersQuery,
        getFamilyDefaultCurrencyQuery: deps.getFamilyDefaultCurrencyQuery,
        getFinancialItemsQuery: deps.getFinancialItemsQuery,
        getBudgetsQuery: deps.getBudgetsQuery,
      }),
      buildFinancialQuestionModel(deps),
      usagePolicy,
    ),
  };

  return {
    useCases,
    registerRoutes(app: FastifyInstance, authenticate: preHandlerHookHandler): void {
      registerAiAssistanceRoutes(app, {
        authenticate,
        requireFamilyMembership: (minRole) =>
          requireFamilyMembership(deps.getFamilyMembershipQuery, minRole),
        parseNaturalLanguageExpenseUseCase: useCases.parseNaturalLanguageExpense,
        scanReceiptUseCase: useCases.scanReceipt,
        confirmSuggestionUseCase: useCases.confirmSuggestion,
        discardSuggestionUseCase: useCases.discardSuggestion,
        getPendingSuggestionsQuery: useCases.getPendingSuggestions,
        askFinancialQuestionUseCase: useCases.askFinancialQuestion,
        getTransferLinksQuery: deps.getTransferLinksQuery,
        aiUsagePolicy: usagePolicy,
      });
    },
  };
}

function buildNaturalLanguageParser(
  deps: AiAssistanceModuleDependencies,
  catalog: ExpenseParsingCatalogPort,
): NaturalLanguageParserPort {
  if (!deps.llmClient) return new FakeNaturalLanguageParser(catalog);
  return new LlmNaturalLanguageParser(deps.llmClient, catalog, { timeZone: AI_USAGE_TIMEZONE });
}

function buildFinancialQuestionModel(
  deps: AiAssistanceModuleDependencies,
): FinancialQuestionModelPort {
  if (!deps.assistantLlmClient) return new FakeFinancialQuestionModel();
  return new LlmFinancialQuestionModel(deps.assistantLlmClient);
}

function buildReceiptScanner(
  deps: AiAssistanceModuleDependencies,
  catalog: ExpenseParsingCatalogPort,
): ReceiptScannerPort {
  if (!deps.receiptLlmClient) return new FakeReceiptScanner(catalog);
  return new LlmReceiptScanner(deps.receiptLlmClient, catalog, { timeZone: AI_USAGE_TIMEZONE });
}

export type { AiAssistanceModule, AiAssistanceModuleDependencies };
export { buildAiAssistanceModule };
