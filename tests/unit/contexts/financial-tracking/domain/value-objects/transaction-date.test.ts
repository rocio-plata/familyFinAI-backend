import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { TransactionDate } from "../../../../../../src/contexts/financial-tracking/domain/value-objects/transaction-date.js";

describe("TransactionDate", () => {
  it("crea una instancia para una fecha pasada", () => {
    const yesterday = new Date(Date.now() - 86_400_000);
    assert.doesNotThrow(() => TransactionDate.of(yesterday));
  });

  it("crea una instancia para fecha reciente (casi ahora)", () => {
    const almostNow = new Date(Date.now() - 1);
    assert.doesNotThrow(() => TransactionDate.of(almostNow));
  });

  it("admite el reloj de un dispositivo algo adelantado y conserva la fecha enviada", () => {
    for (const aheadMs of [250, 4 * 60_000]) {
      const sent = new Date(Date.now() + aheadMs);
      assert.equal(TransactionDate.of(sent).value.getTime(), sent.getTime());
    }
  });

  it("rechaza una fecha que supera el margen de cinco minutos", () => {
    const beyondMargin = new Date(Date.now() + 6 * 60_000);
    assert.throws(() => TransactionDate.of(beyondMargin), { name: "FutureTransactionDateError" });
  });

  it("lanza FutureTransactionDateError para una fecha futura", () => {
    const tomorrow = new Date(Date.now() + 86_400_000);
    assert.throws(() => TransactionDate.of(tomorrow), { name: "FutureTransactionDateError" });
  });
});
