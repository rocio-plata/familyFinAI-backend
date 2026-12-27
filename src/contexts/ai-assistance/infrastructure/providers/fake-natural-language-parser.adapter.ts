// src/contexts/ai-assistance/infrastructure/providers/fake-natural-language-parser.adapter.ts

import { TransactionDate } from "../../../../contexts/financial-tracking/domain/value-objects/transaction-date.js";
import { Currency } from "../../../../shared-kernel/domain/currency.js";
import { Money } from "../../../../shared-kernel/domain/money.js";
import { ExpenseSuggestion } from "../../domain/entities/expense-suggestion.js";
import { UnparseableTextError } from "../../domain/errors/unparseable-text.error.js";
import type { ExpenseParsingCatalogPort } from "../../domain/ports/expense-parsing-catalog.port.js";
import type {
  FamilyContext,
  NaturalLanguageParserPort,
} from "../../domain/ports/natural-language-parser.port.js";
import { resolveSuggestedTransfer } from "../../domain/services/suggested-transfer-resolver.js";
import { ConfidenceScore } from "../../domain/value-objects/confidence-score.js";
import { SuggestionType } from "../../domain/value-objects/suggestion-type.js";

/**
 * Parser determinista (`AI_PROVIDER=fake`): toma el primer número del texto. Con un catálogo
 * propone en la moneda de la familia; sin él, en la moneda por defecto (CLP). Si el texto nombra
 * otra familia de la persona propone una transferencia: un ingreso si dice "recibí", o un gasto.
 */
class FakeNaturalLanguageParser implements NaturalLanguageParserPort {
  constructor(private readonly catalogPort?: ExpenseParsingCatalogPort) {}

  async parse(text: string, context: FamilyContext): Promise<ExpenseSuggestion> {
    const amount = extractAmount(text);
    if (amount === null) throw new UnparseableTextError();

    const currency = await this.currencyOf(context.familyId);
    const minorUnits = Math.round(amount * 10 ** currency.exponent);
    if (minorUnits <= 0) throw new UnparseableTextError();

    const families = context.otherFamilies ?? [];
    const mentioned = families.map(({ name }) => name).filter((name) => mentions(text, name));
    const transfer = resolveSuggestedTransfer(text, mentioned, families, currency.toString());

    return ExpenseSuggestion.create({
      familyId: context.familyId,
      requestedBy: context.requestedBy,
      rawInput: text,
      suggestedType:
        transfer && /recib/i.test(text) ? SuggestionType.Income : SuggestionType.Expense,
      suggestedAmount: Money.ofMinor(minorUnits, currency),
      suggestedCategoryId: null,
      suggestedTagId: null,
      suggestedDate: TransactionDate.of(new Date()),
      confidence: ConfidenceScore.create(0.5),
      transfer,
    });
  }

  private async currencyOf(familyId: string): Promise<Currency> {
    if (!this.catalogPort) return Currency.default();
    const catalog = await this.catalogPort.load(familyId);
    return Currency.of(catalog.currency);
  }
}

/** El texto contiene el nombre como palabras completas. */
function mentions(text: string, name: string): boolean {
  const words = (value: string) =>
    ` ${value
      .toLocaleLowerCase("es")
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean)
      .join(" ")} `;
  return words(text).includes(words(name));
}

function extractAmount(text: string): number | null {
  const match = text.match(/(?:[$]\s*)?(\d[\d.\s]*(?:,\d{1,2})?)/);
  if (!match?.[1]) return null;

  const normalized = match[1].replace(/[.\s]/g, "").replace(",", ".");
  const amount = Number(normalized);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

export { FakeNaturalLanguageParser };
