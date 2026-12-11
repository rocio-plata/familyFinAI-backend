// src/contexts/ai-assistance/infrastructure/providers/llm-answer.ts
// Validación común de las respuestas de un modelo antes de construir Value Objects.
import type {
  ExpenseParsingCatalog,
  ParsingCategory,
} from "../../domain/ports/expense-parsing-catalog.port.js";
import type { SuggestionType } from "../../domain/value-objects/suggestion-type.js";

/** Convierte un monto decimal a la unidad menor; `null` si no es un monto positivo válido. */
function toMinorUnits(amount: string, exponent: number): number | null {
  const match = amount.trim().match(/^(\d{1,15})(?:\.(\d+))?$/);
  if (!match?.[1]) return null;
  const fraction = match[2] ?? "";
  if (fraction.length > exponent) return null;

  const minorUnits = Number(match[1] + fraction.padEnd(exponent, "0"));
  return Number.isSafeInteger(minorUnits) && minorUnits > 0 ? minorUnits : null;
}

function resolveCategory(
  catalog: ExpenseParsingCatalog,
  type: SuggestionType,
  name: string | null,
): ParsingCategory | null {
  if (name === null) return null;
  const wanted = normalizeName(name);
  return (
    catalog.categories.find(
      (category) => category.type === type && normalizeName(category.name) === wanted,
    ) ?? null
  );
}

function resolveTagId(category: ParsingCategory, name: string | null): string | null {
  if (name === null) return null;
  const wanted = normalizeName(name);
  return category.tags.find((tag) => normalizeName(tag.name) === wanted)?.id ?? null;
}

function normalizeName(name: string): string {
  return name.trim().toLocaleLowerCase("es");
}

/** Hoy usa el instante actual; un día pasado, las 12:00 UTC; una fecha inválida o futura, hoy. */
function resolveDate(
  date: string | null,
  today: string,
  now: Date,
): { value: Date; rejected: boolean } {
  if (date === null || date === today) return { value: now, rejected: false };
  if (!isCalendarDate(date) || date > today) return { value: now, rejected: true };
  return { value: new Date(`${date}T12:00:00.000Z`), rejected: false };
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

function localDate(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

export { localDate, resolveCategory, resolveDate, resolveTagId, toMinorUnits };
