// src/contexts/ai-assistance/application/services/receipt-confidence.ts
import { ConfidenceScore } from "../../domain/value-objects/confidence-score.js";

// La confianza que informa un modelo no es fiable: se deriva de lo que se pudo resolver.
// Se suma en centésimas para evitar errores de coma flotante.
const BASE = 50;
const CATEGORY_BONUS = 30;
const MERCHANT_BONUS = 10;
const TAG_BONUS = 5;
const DOUBT_PENALTY = 10;

type ReceiptConfidenceSignals = {
  categoryResolved: boolean;
  tagResolved: boolean;
  merchantRecognized: boolean;
  unknownCategoryProposed: boolean;
  dateRejected: boolean;
};

/** Igual que en texto: sin categoría nunca supera 0,6 y con categoría nunca baja de 0,7. */
function deriveReceiptConfidence(signals: ReceiptConfidenceSignals): ConfidenceScore {
  let hundredths = BASE;
  if (signals.categoryResolved) hundredths += CATEGORY_BONUS;
  if (signals.tagResolved) hundredths += TAG_BONUS;
  if (signals.merchantRecognized) hundredths += MERCHANT_BONUS;
  if (!signals.categoryResolved && signals.unknownCategoryProposed) hundredths -= DOUBT_PENALTY;
  if (signals.dateRejected) hundredths -= DOUBT_PENALTY;
  return ConfidenceScore.create(hundredths / 100);
}

export type { ReceiptConfidenceSignals };
export { deriveReceiptConfidence };
