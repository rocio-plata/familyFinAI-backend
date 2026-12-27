// tests/unit/contexts/ai-assistance/domain/suggested-transfer-resolver.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { resolveSuggestedTransfer } from "../../../../../src/contexts/ai-assistance/domain/services/suggested-transfer-resolver.js";

const family = (name: string, currency = "CLP") => ({ id: name, name, currency });
const personal = family("Mis finanzas personales");
const household = family("Finanzas de la familia");
const parents = family("Mis Papás");
const AMBIGUOUS = { counterpartFamilyId: null, issue: "AMBIGUOUS_FAMILY" };

describe("resolveSuggestedTransfer", () => {
  const resolve = (text: string, proposed: string, families = [personal, household, parents]) =>
    resolveSuggestedTransfer(text, [proposed], families, "CLP");

  test("queda sin resolver si lo escrito encaja igual con otra familia", () => {
    assert.deepEqual(resolve("pasé 9 mil a finanzas", household.name), AMBIGUOUS);
    assert.deepEqual(resolve("pasé 9 mil a FINANZAS.", personal.name), AMBIGUOUS);
  });

  test("resuelve si alguna palabra la distingue, sin mirar acentos ni mayúsculas", () => {
    assert.equal(
      resolve("pasé 9 mil a mis finanzas", personal.name)?.counterpartFamilyId,
      personal.id,
    );
    assert.equal(resolve("le pasé a mis papas", parents.name)?.counterpartFamilyId, parents.id);
  });

  test("el nombre completo basta aunque otra familia lo contenga", () => {
    const [casa, playa] = [family("Casa"), family("Casa Playa")];
    assert.equal(resolve("pasé 9 mil a casa", "Casa", [casa, playa])?.counterpartFamilyId, casa.id);
    assert.equal(
      resolve("pasé a la casa playa", "Casa Playa", [casa, playa])?.counterpartFamilyId,
      playa.id,
    );
  });

  test("un sinónimo que propone el modelo se respeta", () => {
    assert.equal(resolve("le pasé a los viejos", parents.name)?.counterpartFamilyId, parents.id);
  });

  test("la duda se informa antes que la moneda distinta", () => {
    const families = [household, family("Finanzas USA", "USD")];
    assert.deepEqual(resolve("pasé a finanzas", "Finanzas USA", families), AMBIGUOUS);
  });
});
