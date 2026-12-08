// src/contexts/ai-assistance/domain/ports/expense-parsing-catalog.port.ts
import type { SuggestionType } from "../value-objects/suggestion-type.js";

type ParsingTag = {
  id: string;
  name: string;
};

type ParsingCategory = {
  id: string;
  name: string;
  type: SuggestionType;
  /** Solo las etiquetas activas de la categoría. */
  tags: ParsingTag[];
};

type ExpenseParsingCatalog = {
  currency: string;
  categories: ParsingCategory[];
};

/** Lo que un parser necesita conocer de la familia: su moneda y sus categorías y etiquetas activas. */
interface ExpenseParsingCatalogPort {
  load(familyId: string): Promise<ExpenseParsingCatalog>;
}

export type { ExpenseParsingCatalog, ExpenseParsingCatalogPort, ParsingCategory, ParsingTag };
