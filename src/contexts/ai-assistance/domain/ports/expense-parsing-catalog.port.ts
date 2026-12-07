// src/contexts/ai-assistance/domain/ports/expense-parsing-catalog.port.ts
import type { SuggestionType } from "../value-objects/suggestion-type.js";

type ParsingCategory = {
  id: string;
  name: string;
  type: SuggestionType;
};

type ExpenseParsingCatalog = {
  currency: string;
  categories: ParsingCategory[];
};

/** Lo que un parser necesita conocer de la familia: su moneda y sus categorías activas. */
interface ExpenseParsingCatalogPort {
  load(familyId: string): Promise<ExpenseParsingCatalog>;
}

export type { ExpenseParsingCatalog, ExpenseParsingCatalogPort, ParsingCategory };
