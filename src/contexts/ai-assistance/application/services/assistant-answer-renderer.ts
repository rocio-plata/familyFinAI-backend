// src/contexts/ai-assistance/application/services/assistant-answer-renderer.ts
import { AIProviderUnavailableError } from "../../domain/errors/ai-provider-unavailable.error.js";
import { formatMoney, formatPercentage } from "./assistant-money-format.js";
import type { AssistantFactEntry } from "./assistant-query-engine.js";

const MAX_ANSWER_LENGTH = 1000;
const PLACEHOLDER = /\{\{\s*f(\d+)(%|:limit)?\s*\}\}/g;
/** Separa una respuesta en tramos: frases, incisos y enumeraciones con «y» o «e». */
const CLAUSE_BREAK = /[.;:!?\n,]|\s(?:y|e)\s/;
/** Números escritos con palabras: el modelo no puede dar cifras ni años sin marcador. */
const NUMBER_WORDS = /\b(?:mil|miles|millon|millones|billon|billones)\b/;
const FALLBACK_MESSAGE =
  "No puedo darte esa respuesta con cifras confiables. Prueba preguntando por los gastos o " +
  "ingresos de un mes, por categoría, o por el estado de tus presupuestos.";

/**
 * Sustituye los marcadores del modelo por las cifras calculadas. El texto que el modelo
 * escribe no puede traer cifras propias: si trae un monto, un porcentaje o un marcador que no
 * existe, la respuesta se rechaza (nunca se da una cifra aproximada). También se rechaza si
 * cita una cifra en un tramo que nombra otra categoría, etiqueta, medio de pago o miembro de la
 * lista y no la suya (p. ej. «en Transporte van {{f4}}» cuando f4 es Comestibles).
 */
function renderAnswer(text: string, entries: AssistantFactEntry[]): string {
  const cleaned = plainText(text);
  if (cleaned.length === 0) throw new AIProviderUnavailableError("respuesta vacía del modelo");
  if (hasUnsourcedFigure(withoutNames(cleaned.replace(PLACEHOLDER, ""), entries))) {
    throw new AIProviderUnavailableError("el modelo escribió una cifra que no es un marcador");
  }
  checkSubjects(cleaned, entries);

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

/**
 * En cada tramo que nombra alguna cifra de la lista, toda cifra con nombre que se cite ahí debe
 * ser una de las nombradas. Los nombres se comparan sin mayúsculas ni tildes, y un nombre más
 * largo gana a uno más corto que contenga («Salud mental» antes que «Salud»).
 */
function checkSubjects(text: string, entries: AssistantFactEntry[]): void {
  const subjects = [...new Set(entries.flatMap((entry) => (entry.subject ? [entry.subject] : [])))]
    .map((subject) => ({ subject, key: normalize(subject) }))
    .filter(({ key }) => key.length > 0)
    .sort((a, b) => b.key.length - a.key.length);
  if (subjects.length === 0) return;

  // cada nombre se cambia por una ficha antes de cortar, por si un nombre lleva «y» o comas
  let marked = normalize(text);
  subjects.forEach(({ key }, index) => {
    marked = marked.replace(
      new RegExp(`(?<![\\p{L}\\d])${escapeRegExp(key)}(?![\\p{L}\\d])`, "gu"),
      `§${index}§`,
    );
  });

  for (const clause of marked.split(CLAUSE_BREAK)) {
    const named = new Set(
      [...clause.matchAll(/§(\d+)§/g)].map((match) => subjects[Number(match[1])]?.subject),
    );
    if (named.size === 0) continue;
    for (const match of clause.matchAll(PLACEHOLDER)) {
      const subject = entries[Number(match[1]) - 1]?.subject;
      if (subject && !named.has(subject)) {
        throw new AIProviderUnavailableError(`el modelo citó f${match[1]} junto a otro nombre`);
      }
    }
  }
}

/**
 * Quita del texto los nombres y títulos de la lista, que pueden llevar números («Ruta 5000»):
 * esos números son parte del nombre, no cifras del modelo. Devuelve el texto normalizado.
 */
function withoutNames(text: string, entries: AssistantFactEntry[]): string {
  const names = [...new Set(entries.flatMap((entry) => [entry.subject, entry.itemTitle]))]
    .flatMap((name) => (name ? [normalize(name)] : []))
    .filter((name) => name.length > 0)
    .sort((a, b) => b.length - a.length);
  return names.reduce((rest, name) => rest.split(name).join(" "), normalize(text));
}

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasUnsourcedFigure(text: string): boolean {
  if (NUMBER_WORDS.test(normalize(text))) return true;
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
