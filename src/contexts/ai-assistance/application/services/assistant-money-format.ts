// src/contexts/ai-assistance/application/services/assistant-money-format.ts
import type { AssistantMoney } from "../../domain/value-objects/assistant-fact.js";

const EXPONENTS: Record<string, number> = { CLP: 0, USD: 2, EUR: 2 };

/** Monto legible en español de Chile: `$286.450`, `US$1.234,50`. */
function formatMoney(money: AssistantMoney): string {
  const exponent = EXPONENTS[money.currency] ?? 0;
  return new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: money.currency,
    minimumFractionDigits: exponent,
    maximumFractionDigits: exponent,
  }).format(money.amount / 10 ** exponent);
}

function formatPercentage(value: number, signed: boolean): string {
  const text = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 }).format(Math.abs(value));
  const sign = value < 0 ? "-" : signed && value > 0 ? "+" : "";
  return `${sign}${text} %`;
}

export { formatMoney, formatPercentage };
