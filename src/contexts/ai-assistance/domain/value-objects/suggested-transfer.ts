// src/contexts/ai-assistance/domain/value-objects/suggested-transfer.ts

/** Por qué no se pudo elegir la otra familia. */
type TransferIssue = "AMBIGUOUS_FAMILY" | "OTHER_CURRENCY";

/**
 * La sugerencia es una transferencia con otra familia de la persona: esa familia, o el motivo por
 * el que debe elegirla. El sentido lo da el tipo propuesto: un gasto sale y un ingreso entra.
 */
type SuggestedTransfer =
  | { counterpartFamilyId: string; issue: null }
  | { counterpartFamilyId: null; issue: TransferIssue };

export type { SuggestedTransfer, TransferIssue };
