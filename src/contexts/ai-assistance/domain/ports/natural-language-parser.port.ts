// src/contexts/ai-assistance/domain/ports/natural-language-parser.port.ts
import type { ExpenseSuggestion } from "../entities/expense-suggestion.js";
import type { UserFamily } from "./user-families.port.js";

type FamilyContext = {
  familyId: string;
  requestedBy: string;
  /** Con las que se pueden proponer transferencias; sin ellas, solo gastos e ingresos. */
  otherFamilies?: UserFamily[];
};

interface NaturalLanguageParserPort {
  parse(text: string, context: FamilyContext): Promise<ExpenseSuggestion>;
}

export type { FamilyContext, NaturalLanguageParserPort };
