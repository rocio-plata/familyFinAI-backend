// tests/unit/shared-kernel/domain/period.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { Period } from "../../../../src/shared-kernel/domain/period.js";

describe("Period", () => {
  test("devuelve el mes anterior, cruzando de año", () => {
    assert.equal(Period.of(2026, 12).previous().toString(), "2026-11");
    assert.equal(Period.of(2027, 1).previous().toString(), "2026-12");
  });
});
