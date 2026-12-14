// src/contexts/ai-assistance/domain/ports/financial-question-model.port.ts
import type { AssistantTurn } from "../value-objects/assistant-question.js";

type AssistantQueryKind =
  | "TOTAL"
  | "BY_CATEGORY"
  | "BY_TAG"
  | "BY_PAYMENT_METHOD"
  | "BY_MEMBER"
  | "TREND"
  | "TOP_ITEMS"
  | "BUDGETS"
  | "COMPARE";

/** Consulta de un conjunto fijo: el modelo la elige, el backend la calcula. */
type AssistantQuery = {
  kind: AssistantQueryKind;
  type: "EXPENSE" | "INCOME";
  /** Rango de días `YYYY-MM-DD`, ambos inclusive. */
  from: string;
  to: string;
  /** Segundo período, solo para `COMPARE`. */
  compareFrom: string | null;
  compareTo: string | null;
  categoryName: string | null;
  tagName: string | null;
  paymentMethodName: string | null;
  memberName: string | null;
  limit: number | null;
};

type AssistantPlan =
  | { outcome: "QUERY"; queries: AssistantQuery[] }
  /** Pregunta ambigua: `message` pide aclarar. */
  | { outcome: "CLARIFY"; message: string }
  /** No es una pregunta de finanzas o no se puede llevar a una consulta. */
  | { outcome: "UNANSWERABLE"; message: string };

/** Lo que el modelo conoce de la familia: nombres, nunca ids de personas. */
type AssistantModelCatalog = {
  currency: string;
  expenseCategories: Array<{ name: string; tags: string[] }>;
  incomeCategories: Array<{ name: string; tags: string[] }>;
  paymentMethods: string[];
  memberNames: string[];
};

type AssistantPlanRequest = {
  question: string;
  today: string;
  history: AssistantTurn[];
  catalog: AssistantModelCatalog;
};

/** Cifra ya calculada, presentada al modelo con una referencia para citarla. */
type AssistantComposeFact = {
  ref: string;
  label: string;
  /** Cómo se nombra la cifra en la respuesta (categoría, etiqueta, medio o miembro); null si no tiene. */
  name: string | null;
  /** Monto ya formateado: el modelo debe citar `{{ref}}`, no copiarlo. */
  amount: string;
  limit: string | null;
  /** De qué es el porcentaje (`{{ref%}}`), p. ej. «usado del límite»; null si no tiene. */
  percentageMeaning: string | null;
  itemTitle: string | null;
};

type AssistantComposeRequest = {
  question: string;
  today: string;
  history: AssistantTurn[];
  facts: AssistantComposeFact[];
};

/**
 * Los dos pasos del modelo: traducir la pregunta a consultas y redactar la respuesta con las
 * cifras que el backend calculó. En la redacción las cifras se citan con marcadores
 * (`{{f1}}`, `{{f1%}}`) que el backend sustituye; el modelo nunca escribe una cifra.
 */
interface FinancialQuestionModelPort {
  plan(request: AssistantPlanRequest): Promise<AssistantPlan>;
  compose(request: AssistantComposeRequest): Promise<string>;
}

export type {
  AssistantComposeFact,
  AssistantComposeRequest,
  AssistantModelCatalog,
  AssistantPlan,
  AssistantPlanRequest,
  AssistantQuery,
  AssistantQueryKind,
  FinancialQuestionModelPort,
};
