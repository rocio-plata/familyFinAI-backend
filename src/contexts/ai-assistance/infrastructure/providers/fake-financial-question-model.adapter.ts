// src/contexts/ai-assistance/infrastructure/providers/fake-financial-question-model.adapter.ts
import {
  addMonths,
  firstDayOf,
  lastDayOf,
  monthOf,
} from "../../application/services/assistant-dates.js";
import type {
  AssistantComposeRequest,
  AssistantPlan,
  AssistantPlanRequest,
  AssistantQuery,
  AssistantQueryKind,
  FinancialQuestionModelPort,
} from "../../domain/ports/financial-question-model.port.js";

const UNANSWERABLE_MESSAGE =
  "Solo puedo responder preguntas sobre las finanzas de tu familia, por ejemplo cuánto " +
  "gastaron este mes, en qué categorías o cómo van los presupuestos.";

/**
 * Modelo determinista (`AI_ASSISTANT_PROVIDER=fake`) para probar la app sin proveedor: reconoce
 * unas pocas preguntas por palabras clave y redacta citando las cifras reales del backend.
 */
class FakeFinancialQuestionModel implements FinancialQuestionModelPort {
  async plan(request: AssistantPlanRequest): Promise<AssistantPlan> {
    const text = normalize(request.question);
    const kind = pickKind(text);
    if (!kind) return { outcome: "UNANSWERABLE", message: UNANSWERABLE_MESSAGE };

    const month = monthOf(request.today);
    const query = (overrides: Partial<AssistantQuery> = {}): AssistantQuery => ({
      kind,
      type: /ingres|ganamos|sueldo/.test(text) ? "INCOME" : "EXPENSE",
      from: firstDayOf(month),
      to: request.today,
      compareFrom: null,
      compareTo: null,
      categoryName: null,
      tagName: null,
      paymentMethodName: null,
      memberName:
        request.catalog.memberNames.find((name) => text.includes(normalize(name))) ?? null,
      limit: null,
      ...overrides,
    });

    if (/mes pasado|mes anterior/.test(text) && kind !== "COMPARE") {
      const previous = addMonths(month, -1);
      return {
        outcome: "QUERY",
        queries: [query({ from: firstDayOf(previous), to: lastDayOf(previous) })],
      };
    }
    if (kind === "TREND") {
      return {
        outcome: "QUERY",
        queries: [query({ from: firstDayOf(addMonths(month, -2)) })],
      };
    }
    if (kind === "COMPARE") {
      const previous = addMonths(month, -1);
      return {
        outcome: "QUERY",
        queries: [query({ compareFrom: firstDayOf(previous), compareTo: lastDayOf(previous) })],
      };
    }
    return { outcome: "QUERY", queries: [query()] };
  }

  async compose(request: AssistantComposeRequest): Promise<string> {
    const lines = request.facts.map((fact) => {
      const percentage = fact.percentageMeaning !== null ? ` ({{${fact.ref}%}})` : "";
      const limit = fact.limit ? ` de {{${fact.ref}:limit}}` : "";
      const title = fact.itemTitle ? ` (${fact.itemTitle})` : "";
      return `${fact.label}${title}: {{${fact.ref}}}${limit}${percentage}`;
    });
    return `Esto es lo que encontré. ${lines.join(". ")}.`;
  }
}

function pickKind(text: string): AssistantQueryKind | null {
  if (/presupuesto/.test(text)) return "BUDGETS";
  if (/compar|respecto|frente al/.test(text)) return "COMPARE";
  if (/mes a mes|tendencia|evolucion/.test(text)) return "TREND";
  if (/mayor|mas caro/.test(text)) return "TOP_ITEMS";
  if (/quien|que miembro/.test(text)) return "BY_MEMBER";
  if (/medio de pago|tarjeta|efectivo/.test(text)) return "BY_PAYMENT_METHOD";
  if (/categoria|donde|en que|ahorr|menos/.test(text)) return "BY_CATEGORY";
  if (/gast|cuanto|ingres|ganamos|lucas/.test(text)) return "TOTAL";
  return null;
}

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

export { FakeFinancialQuestionModel };
