// src/contexts/ai-assistance/application/commands/ask-financial-question.usecase.ts
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { UserId } from "../../../family-access/domain/value-objects/user-id.js";
import { AIProviderUnavailableError } from "../../domain/errors/ai-provider-unavailable.error.js";
import type { AssistantDataPort } from "../../domain/ports/assistant-data.port.js";
import type {
  AssistantComposeRequest,
  AssistantModelCatalog,
  FinancialQuestionModelPort,
} from "../../domain/ports/financial-question-model.port.js";
import type { AssistantFact } from "../../domain/value-objects/assistant-fact.js";
import type { AssistantQuestion } from "../../domain/value-objects/assistant-question.js";
import type { AiUsagePolicy } from "../services/ai-usage-policy.js";
import { renderAnswer, sanitizeMessage } from "../services/assistant-answer-renderer.js";
import { formatMoney } from "../services/assistant-money-format.js";
import {
  type AssistantFactEntry,
  AssistantQueryEngine,
} from "../services/assistant-query-engine.js";

type AskFinancialQuestionInput = {
  familyId: FamilyId;
  requestedBy: UserId;
  question: AssistantQuestion;
};

type AssistantUsage = {
  limit: number;
  used: number;
  remaining: number;
  resetsAt: string;
};

type AskFinancialQuestionOutput = {
  answer: string;
  facts: AssistantFact[];
  usage: AssistantUsage;
};

/**
 * Responde una pregunta en lenguaje natural sobre las finanzas de la familia, solo en
 * lectura. El modelo traduce la pregunta a consultas fijas; el backend calcula las cifras
 * sobre los movimientos y el modelo solo las cita. Cada respuesta (también la que explica que
 * no se puede responder) gasta 1 de la cuota diaria; un error no gasta.
 */
class AskFinancialQuestionUseCase {
  private readonly engine: AssistantQueryEngine;

  constructor(
    private readonly data: AssistantDataPort,
    private readonly model: FinancialQuestionModelPort,
    private readonly usagePolicy?: AiUsagePolicy,
  ) {
    this.engine = new AssistantQueryEngine(data);
  }

  async execute(input: AskFinancialQuestionInput): Promise<AskFinancialQuestionOutput> {
    const userId = input.requestedBy.toString();
    const familyId = input.familyId.toString();
    const { question, today, history } = input.question;
    await this.usagePolicy?.assertAvailable(userId);

    const catalog = await this.data.loadCatalog(familyId);
    const plan = await this.model.plan({
      question,
      today,
      history,
      catalog: toModelCatalog(catalog),
    });

    let answer: string;
    let facts: AssistantFact[] = [];

    if (plan.outcome !== "QUERY") {
      answer = sanitizeMessage(plan.message);
    } else {
      const result = await this.engine.run(familyId, plan.queries, catalog, today);
      if (!result.ok) {
        answer = result.message;
      } else if (result.entries.length === 0) {
        answer = sanitizeMessage("No encontré datos para responder esa pregunta.");
      } else {
        const request: AssistantComposeRequest = {
          question,
          today,
          history,
          facts: result.entries.map((entry, index) => ({
            ref: `f${index + 1}`,
            label: entry.fact.label,
            name: entry.subject,
            amount: formatMoney(entry.fact.amount),
            limit: entry.fact.limit ? formatMoney(entry.fact.limit) : null,
            percentageMeaning:
              entry.fact.percentage === null ? null : (entry.percentageMeaning ?? "porcentaje"),
            itemTitle: entry.itemTitle,
          })),
        };
        answer = await this.composeAnswer(request, result.entries);
        facts = result.entries.map((entry) => entry.fact);
      }
    }

    await this.usagePolicy?.consume(userId);
    const usage = this.usagePolicy
      ? await this.usagePolicy.status(userId)
      : { limit: 0, used: 0, remaining: 0, resetsAt: new Date().toISOString() };
    return { answer, facts, usage };
  }

  /**
   * Redacta y sustituye las cifras. Si la redacción se rechaza (una cifra propia o citada junto a
   * otro nombre) se pide una vez más; un fallo del proveedor al redactar no se reintenta.
   */
  private async composeAnswer(
    request: AssistantComposeRequest,
    entries: AssistantFactEntry[],
  ): Promise<string> {
    const first = await this.model.compose(request);
    try {
      return renderAnswer(first, entries);
    } catch (error) {
      if (!(error instanceof AIProviderUnavailableError)) throw error;
    }
    return renderAnswer(await this.model.compose(request), entries);
  }
}

/** Solo nombres: nunca ids, correos ni datos de otras familias. */
function toModelCatalog(
  catalog: Awaited<ReturnType<AssistantDataPort["loadCatalog"]>>,
): AssistantModelCatalog {
  const named = (type: "EXPENSE" | "INCOME") =>
    catalog.categories
      .filter((category) => category.type === type)
      .map((category) => ({ name: category.name, tags: category.tags.map((tag) => tag.name) }));
  return {
    currency: catalog.currency,
    expenseCategories: named("EXPENSE"),
    incomeCategories: named("INCOME"),
    paymentMethods: catalog.paymentMethods.map((method) => method.name),
    memberNames: catalog.members.map((member) => member.displayName),
  };
}

export type { AskFinancialQuestionInput, AskFinancialQuestionOutput };
export { AskFinancialQuestionUseCase };
