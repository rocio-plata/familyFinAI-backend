// src/contexts/financial-tracking/domain/value-objects/transfer-direction.ts
import { FinancialItemType } from "./financial-item-type.js";

/** Sentido del dinero visto desde una de las dos familias. */
enum TransferDirection {
  Out = "OUT",
  In = "IN",
}

function typeForDirection(direction: TransferDirection): FinancialItemType {
  return direction === TransferDirection.Out ? FinancialItemType.Expense : FinancialItemType.Income;
}

function oppositeDirection(direction: TransferDirection): TransferDirection {
  return direction === TransferDirection.Out ? TransferDirection.In : TransferDirection.Out;
}

export { oppositeDirection, TransferDirection, typeForDirection };
