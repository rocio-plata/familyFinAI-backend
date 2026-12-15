// tests/unit/contexts/ai-assistance/application/assistant-answer-renderer.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { renderAnswer } from "../../../../../src/contexts/ai-assistance/application/services/assistant-answer-renderer.js";
import type { AssistantFactEntry } from "../../../../../src/contexts/ai-assistance/application/services/assistant-query-engine.js";
import { AIProviderUnavailableError } from "../../../../../src/contexts/ai-assistance/domain/errors/ai-provider-unavailable.error.js";

function fact(subject: string | null, amount: number, limit: number | null = null) {
  const entry: AssistantFactEntry = {
    fact: {
      label: subject
        ? `Presupuesto de ${subject}, diciembre 2026`
        : "Gastos totales, diciembre 2026",
      amount: { amount, currency: "CLP" },
      limit: limit === null ? null : { amount: limit, currency: "CLP" },
      percentage: limit === null ? null : Math.round((amount / limit) * 1000) / 10,
      from: "2026-12-01",
      to: "2026-12-14",
      type: "EXPENSE",
      categoryId: null,
      tagId: null,
      paymentMethodId: null,
      memberId: null,
    },
    itemTitle: null,
    signedPercentage: false,
    subject,
    percentageMeaning: limit === null ? null : "usado del límite",
  };
  return entry;
}

const budgets = [
  fact("Comestibles", 130_973, 250_000),
  fact("Transporte", 16_753, 45_000),
  fact("Tiempo Libre", 28_000, 30_000),
];

describe("renderAnswer", () => {
  test("sustituye cada marcador citado junto a su nombre, antes o después", () => {
    const text =
      "En Comestibles llevan {{f1}} de {{f1:limit}}, un {{f1%}}. " +
      "Gastaron {{f2}} en Transporte y {{f3}} en Tiempo Libre.";

    assert.equal(
      renderAnswer(text, budgets),
      "En Comestibles llevan $130.973 de $250.000, un 52,4 %. " +
        "Gastaron $16.753 en Transporte y $28.000 en Tiempo Libre.",
    );
  });

  test("rechaza un marcador citado junto al nombre de otra cifra", () => {
    const text = "En transporte vamos con {{f1}} de {{f2:limit}}, un {{f2%}}.";

    assert.throws(() => renderAnswer(text, budgets), AIProviderUnavailableError);
  });

  test("compara los nombres sin mayúsculas ni tildes", () => {
    const withAccents = [fact("Café", 5000, 10_000), fact("Salud", 7000, 9000)];

    assert.throws(
      () => renderAnswer("En el cafe se fueron {{f2}}.", withAccents),
      AIProviderUnavailableError,
    );
    assert.equal(
      renderAnswer("En el cafe se fueron {{f1}}.", withAccents),
      "En el cafe se fueron $5.000.",
    );
    assert.throws(
      () => renderAnswer("En tiempo libre van {{f1}}.", budgets),
      AIProviderUnavailableError,
    );
  });

  test("una cifra sin nombre, como un total, se puede citar en cualquier frase", () => {
    const entries = [fact("Comestibles", 130_973, 250_000), fact(null, 636_147)];

    assert.equal(
      renderAnswer("En Comestibles van {{f1}} de {{f2}} gastados en total.", entries),
      "En Comestibles van $130.973 de $636.147 gastados en total.",
    );
  });

  test("rechaza números o años escritos con palabras", () => {
    for (const text of [
      "En diciembre de dos mil veintiocho van {{f1}} en Comestibles.",
      "Llevan casi un millón en Comestibles: {{f1}}.",
      "Son mil pesos más en Comestibles, {{f1}}.",
    ]) {
      assert.throws(() => renderAnswer(text, budgets), AIProviderUnavailableError, text);
    }
  });

  test("no confunde palabras que solo contienen «mil», como «familia»", () => {
    assert.equal(
      renderAnswer("Hola familia, en Comestibles van {{f1}}.", budgets),
      "Hola familia, en Comestibles van $130.973.",
    );
  });

  test("acepta los números que forman parte del nombre de una cifra", () => {
    const named = [fact("Ahorro 10%", 5000, 10_000), fact("Ruta 5000", 7000, 9000)];

    assert.equal(
      renderAnswer("En Ahorro 10% van {{f1}} y en ruta 5000 van {{f2}}.", named),
      "En Ahorro 10% van $5.000 y en ruta 5000 van $7.000.",
    );
  });

  test("acepta los números del título de un movimiento", () => {
    const top = { ...fact(null, 12_000), itemTitle: "Compra de $12.000 en feria" };

    assert.equal(
      renderAnswer("El mayor fue «Compra de $12.000 en feria», con {{f1}}.", [top]),
      "El mayor fue «Compra de $12.000 en feria», con $12.000.",
    );
  });

  test("sigue rechazando una cifra propia junto a un nombre con números", () => {
    const named = [fact("Ruta 5000", 7000, 9000)];

    assert.throws(
      () => renderAnswer("En Ruta 5000 van {{f1}}, unos $8.000.", named),
      AIProviderUnavailableError,
    );
  });
});
