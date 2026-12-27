// /src/contexts/financial-tracking/domain/value-objects/transaction-date.ts

import { FutureTransactionDateError } from "../errors/future-transaction-date.error.js";

/** Desfase admitido entre el reloj de quien registra y el del servidor: "ahora" no debe parecer futuro. */
const CLOCK_SKEW_TOLERANCE_MS = 5 * 60_000;

class TransactionDate {
  private constructor(readonly value: Date) {}

  static of(date: Date): TransactionDate {
    if (date.getTime() > Date.now() + CLOCK_SKEW_TOLERANCE_MS) {
      throw new FutureTransactionDateError();
    }
    return new TransactionDate(date);
  }

  equals(other: TransactionDate): boolean {
    return this.value.getTime() === other.value.getTime();
  }
}

export { TransactionDate };
