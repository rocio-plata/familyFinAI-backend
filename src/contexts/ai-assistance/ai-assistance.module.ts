// src/contexts/ai-assistance/ai-assistance.module.ts
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import { requireFamilyMembership } from "../../platform/auth/require-family-membership.middleware.js";
import type { EventBus } from "../../platform/events/event-bus.js";
import type { GetFamilyDefaultCurrencyQuery } from "../family-access/application/queries/get-family-default-currency.query.js";
import type { GetFamilyMembershipQuery } from "../family-access/application/queries/get-family-membership.query.js";
import { FamilyId } from "../family-access/domain/value-objects/family-id.js";
import type { CreateFinancialItemUseCase } from "../financial-tracking/application/commands/create-financial-item.usecase.js";
import type { GetCategoriesQuery } from "../financial-tracking/application/queries/get-categories.query.js";
import type { GetFinancialItemQuery } from "../financial-tracking/application/queries/get-financial-item.query.js";
import { ConfirmSuggestionUseCase } from "./application/commands/confirm-suggestion.usecase.js";
import { DiscardSuggestionUseCase } from "./application/commands/discard-suggestion.usecase.js";
import { ParseNaturalLanguageExpenseUseCase } from "./application/commands/parse-natural-language-expense.usecase.js";
import { ScanReceiptUseCase } from "./application/commands/scan-receipt.usecase.js";
import { GetPendingSuggestionsQuery } from "./application/queries/get-pending-suggestions.query.js";
import { AI_USAGE_TIMEZONE, AiUsagePolicy } from "./application/services/ai-usage-policy.js";
import type { CategoryLookupPort } from "./domain/ports/category-lookup.port.js";
import type { NaturalLanguageParserPort } from "./domain/ports/natural-language-parser.port.js";
import type { AiUsageRepository } from "./domain/repositories/ai-usage.repository.js";
import type { MerchantCategoryHistoryRepository } from "./domain/repositories/merchant-category-history.repository.js";
import type { SuggestionRepository } from "./domain/repositories/suggestion.repository.js";
import { FinancialTrackingExpenseParsingCatalog } from "./infrastructure/adapters/financial-tracking-expense-parsing-catalog.adapter.js";
import { registerAiAssistanceRoutes } from "./infrastructure/http/ai-assistance.routes.js";
import { FakeNaturalLanguageParser } from "./infrastructure/providers/fake-natural-language-parser.adapter.js";
import { FakeReceiptScanner } from "./infrastructure/providers/fake-receipt-scanner.adapter.js";
import type { LlmClient } from "./infrastructure/providers/llm/llm-client.js";
import { LlmNaturalLanguageParser } from "./infrastructure/providers/llm-natural-language-parser.adapter.js";

interface AiAssistanceModuleDependencies {
  suggestionRepository: SuggestionRepository;
  merchantCategoryHistoryRepository: MerchantCategoryHistoryRepository;
  eventBus: EventBus;
  getCategoriesQuery: GetCategoriesQuery;
  getFamilyMembershipQuery: GetFamilyMembershipQuery;
  getFamilyDefaultCurrencyQuery: GetFamilyDefaultCurrencyQuery;
  createFinancialItemUseCase: CreateFinancialItemUseCase;
  getFinancialItemQuery: GetFinancialItemQuery;
  aiUsageRepository?: AiUsageRepository;
  /** Sin cliente se usan los adaptadores deterministas (`AI_PROVIDER=fake`). */
  llmClient?: LlmClient | undefined;
}

interface AiAssistanceModule {
  useCases: {
    parseNaturalLanguageExpense: ParseNaturalLanguageExpenseUseCase;
    scanReceipt: ScanReceiptUseCase;
    confirmSuggestion: ConfirmSuggestionUseCase;
    discardSuggestion: DiscardSuggestionUseCase;
    getPendingSuggestions: GetPendingSuggestionsQuery;
  };
  registerRoutes(app: FastifyInstance, authenticate: preHandlerHookHandler): void;
}

class FinancialTrackingCategoryLookup implements CategoryLookupPort {
  constructor(private readonly getCategoriesQuery: GetCategoriesQuery) {}

  async findByNameHint(familyId: string, nameHint: string): Promise<string | null> {
    const categories = await this.getCategoriesQuery.execute({ familyId: FamilyId.of(familyId) });
    const match = categories.find(
      (category) => category.name.toString().toLowerCase() === nameHint.trim().toLowerCase(),
    );
    return match?.id.toString() ?? null;
  }
}

function buildAiAssistanceModule(deps: AiAssistanceModuleDependencies): AiAssistanceModule {
  const parser = buildNaturalLanguageParser(deps);
  const scanner = new FakeReceiptScanner();
  const categoryLookup = new FinancialTrackingCategoryLookup(deps.getCategoriesQuery);
  const usagePolicy = deps.aiUsageRepository
    ? new AiUsagePolicy(deps.aiUsageRepository)
    : undefined;
  const useCases = {
    parseNaturalLanguageExpense: new ParseNaturalLanguageExpenseUseCase(
      parser,
      deps.suggestionRepository,
      deps.eventBus,
      usagePolicy,
    ),
    scanReceipt: new ScanReceiptUseCase(
      scanner,
      deps.merchantCategoryHistoryRepository,
      categoryLookup,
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
    ),
    discardSuggestion: new DiscardSuggestionUseCase(deps.suggestionRepository, deps.eventBus),
    getPendingSuggestions: new GetPendingSuggestionsQuery(deps.suggestionRepository),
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
        aiUsagePolicy: usagePolicy,
      });
    },
  };
}

function buildNaturalLanguageParser(
  deps: AiAssistanceModuleDependencies,
): NaturalLanguageParserPort {
  const catalog = new FinancialTrackingExpenseParsingCatalog(
    deps.getCategoriesQuery,
    deps.getFamilyDefaultCurrencyQuery,
  );
  if (!deps.llmClient) return new FakeNaturalLanguageParser(catalog);
  return new LlmNaturalLanguageParser(deps.llmClient, catalog, { timeZone: AI_USAGE_TIMEZONE });
}

export type { AiAssistanceModule, AiAssistanceModuleDependencies };
export { buildAiAssistanceModule };
