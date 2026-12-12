// src/contexts/ai-assistance/application/services/assistant-answer-renderer.ts
import { AIProviderUnavailableError } from "../../domain/errors/ai-provider-unavailable.error.js";
import { formatMoney, formatPercentage } from "./assistant-money-format.js";
import type { AssistantFactEntry } from "./assistant-query-engine.js";

const MAX_ANSWER_LENGTH = 1000;
const PLACEHOLDER = /\{\{\s*f(\d+)(%|:limit)?\s*\}\}/g;
const FALLBACK_MESSAGE =
  "No puedo darte esa respuesta con cifras confiables. Prueba preguntando por los gastos o " +
  "ingresos de un mes, por categoría, o por el estado de tus presupuestos.";

/**
 * Sustituye los marcadores del modelo por las cifras calculadas. El texto que el modelo
 * escribe no puede traer cifras propias: si trae un monto, un porcentaje o un marcador que no
 * existe, la respuesta se rechaza (nunca se da una cifra aproximada).
 */
function renderAnswer(text: string, entries: AssistantFactEntry[]): string {
  const cleaned = plainText(text);
  if (cleaned.length === 0) throw new AIProviderUnavailableError("respuesta vacía del modelo");
  if (hasUnsourcedFigure(cleaned.replace(PLACEHOLDER, ""))) {
    throw new AIProviderUnavailableError("el modelo escribió una cifra que no es un marcador");
  }

  const rendered = cleaned.replace(PLACEHOLDER, (_whole, index: string, suffix?: string) => {
    const found = entries[Number(index) - 1];
    if (!found) throw new AIProviderUnavailableError(`marcador desconocido f${index}`);
    const { fact } = found;
    if (suffix === "%") {
      if (fact.percentage === null) throw new AIProviderUnavailableError("porcentaje inexistente");
      return formatPercentage(fact.percentage, found.signedPercentage);
    }
    if (suffix === ":limit") {
      if (fact.limit === null) throw new AIProviderUnavailableError("límite inexistente");
      return formatMoney(fact.limit);
    }
    return formatMoney(fact.amount);
  });
  if (rendered.includes("{{")) {
    throw new AIProviderUnavailableError("marcador mal formado en la respuesta");
  }
  return truncate(rendered);
}

/** Mensaje del modelo que no usa cifras (aclaración o pregunta sin respuesta). */
function sanitizeMessage(text: string): string {
  const cleaned = plainText(text);
  if (cleaned.length === 0 || hasUnsourcedFigure(cleaned) || cleaned.includes("{{")) {
    return FALLBACK_MESSAGE;
  }
  return truncate(cleaned);
}

/** Sin Markdown ni HTML. */
function plainText(text: string): string {
  return text
    .replace(/<[^>]*>/g, "")
    .replace(/[*_`#>]+/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

function hasUnsourcedFigure(text: string): boolean {
  const withoutYears = text.replace(/\b(?:19|20)\d{2}\b/g, "");
  return (
    /[$€]\s?\d/.test(withoutYears) ||
    /\d[\d.,]*\s?%/.test(withoutYears) ||
    /\b\d{1,3}(?:[.,]\d{3})+\b/.test(withoutYears) ||
    /\b\d{4,}\b/.test(withoutYears)
  );
}

function truncate(text: string): string {
  if (text.length <= MAX_ANSWER_LENGTH) return text;
  const cut = text.slice(0, MAX_ANSWER_LENGTH);
  const sentenceEnd = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("."));
  return sentenceEnd > MAX_ANSWER_LENGTH / 2 ? cut.slice(0, sentenceEnd + 1) : `${cut.trim()}…`;
}

export { FALLBACK_MESSAGE, renderAnswer, sanitizeMessage };
