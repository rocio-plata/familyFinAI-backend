// src/contexts/ai-assistance/infrastructure/adapters/financial-tracking-expense-parsing-catalog.adapter.ts
import type { GetFamilyDefaultCurrencyQuery } from "../../../family-access/application/queries/get-family-default-currency.query.js";
import { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { GetCategoriesQuery } from "../../../financial-tracking/application/queries/get-categories.query.js";
import { FinancialItemType } from "../../../financial-tracking/domain/value-objects/financial-item-type.js";
import { TagStatus } from "../../../financial-tracking/domain/value-objects/tag-status.js";
import type {
  ExpenseParsingCatalog,
  ExpenseParsingCatalogPort,
} from "../../domain/ports/expense-parsing-catalog.port.js";
import { SuggestionType } from "../../domain/value-objects/suggestion-type.js";

/** Lee la moneda de la familia y sus categorías y etiquetas activas desde los contextos dueños. */
class FinancialTrackingExpenseParsingCatalog implements ExpenseParsingCatalogPort {
  constructor(
    private readonly getCategoriesQuery: GetCategoriesQuery,
    private readonly getFamilyDefaultCurrencyQuery: GetFamilyDefaultCurrencyQuery,
  ) {}

  async load(familyId: string): Promise<ExpenseParsingCatalog> {
    const id = FamilyId.of(familyId);
    const [currency, categories] = await Promise.all([
      this.getFamilyDefaultCurrencyQuery.execute({ familyId: id }),
      this.getCategoriesQuery.execute({ familyId: id }),
    ]);

    return {
      currency: currency.toString(),
      categories: categories.map((category) => ({
        id: category.id.toString(),
        name: category.name.toString(),
        type:
          category.type === FinancialItemType.Income
            ? SuggestionType.Income
            : SuggestionType.Expense,
        tags: category.tags
          .filter((tag) => tag.status === TagStatus.Active)
          .map((tag) => ({ id: tag.id.toString(), name: tag.name.toString() })),
      })),
    };
  }
}

export { FinancialTrackingExpenseParsingCatalog };
