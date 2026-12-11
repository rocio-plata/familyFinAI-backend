// tests/unit/contexts/ai-assistance/doubles/static-parsing-catalog.ts
import type {
  ExpenseParsingCatalog,
  ExpenseParsingCatalogPort,
} from "../../../../../src/contexts/ai-assistance/domain/ports/expense-parsing-catalog.port.js";
import { SuggestionType } from "../../../../../src/contexts/ai-assistance/domain/value-objects/suggestion-type.js";

const SUPERMARKET_ID = "33333333-3333-4333-8333-333333333333";
const FRUIT_ID = "44444444-4444-4444-8444-444444444444";
const SALARY_ID = "55555555-5555-4555-8555-555555555555";

/** Doble del catálogo: una categoría de gasto con una etiqueta y una de ingreso. */
class StaticParsingCatalog implements ExpenseParsingCatalogPort {
  constructor(private readonly currency = "CLP") {}

  async load(): Promise<ExpenseParsingCatalog> {
    return {
      currency: this.currency,
      categories: [
        {
          id: SUPERMARKET_ID,
          name: "Supermercado",
          type: SuggestionType.Expense,
          tags: [{ id: FRUIT_ID, name: "Frutas" }],
        },
        { id: SALARY_ID, name: "Sueldo", type: SuggestionType.Income, tags: [] },
      ],
    };
  }
}

export { FRUIT_ID, SALARY_ID, StaticParsingCatalog, SUPERMARKET_ID };
