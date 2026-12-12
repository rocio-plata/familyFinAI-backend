// tests/unit/contexts/ai-assistance/infrastructure/llm-receipt-scanner.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { AIProviderUnavailableError } from "../../../../../src/contexts/ai-assistance/domain/errors/ai-provider-unavailable.error.js";
import { UnreadableReceiptError } from "../../../../../src/contexts/ai-assistance/domain/errors/unreadable-receipt.error.js";
import { LlmReceiptScanner } from "../../../../../src/contexts/ai-assistance/infrastructure/providers/llm-receipt-scanner.adapter.js";
import { ScriptedLlmClient } from "../doubles/scripted-llm-client.js";
import {
  FRUIT_ID,
  StaticParsingCatalog,
  SUPERMARKET_ID,
} from "../doubles/static-parsing-catalog.js";

const context = {
  familyId: "11111111-1111-4111-8111-111111111111",
  requestedBy: "22222222-2222-4222-8222-222222222222",
};
const image = {
  reference: "receipt.jpg",
  contentType: "image/jpeg",
  content: new Uint8Array([0xff, 0xd8, 0xff]),
};
const now = new Date("2026-09-10T15:00:00.000Z");
const answer = {
  merchantName: "Jumbo",
  total: "12990",
  date: "2026-09-08",
  categoryName: "supermercado",
  tagName: "Frutas",
};

describe("LlmReceiptScanner", () => {
  let llm: ScriptedLlmClient;

  beforeEach(() => {
    llm = new ScriptedLlmClient();
  });

  const scan = (currency = "CLP") =>
    new LlmReceiptScanner(llm, new StaticParsingCatalog(currency), {
      now: () => now,
      timeZone: "America/Santiago",
    }).scan(image, context);

  test("envía la imagen, la moneda y solo las categorías de gasto", async () => {
    llm.replyWithJson(answer);

    await scan("USD");

    const request = llm.requests[0];
    assert.deepEqual(request?.image, { mimeType: "image/jpeg", data: "/9j/" });
    assert.match(request?.system ?? "", /USD/);
    assert.match(request?.system ?? "", /Supermercado/);
    assert.match(request?.system ?? "", /Frutas/);
    assert.doesNotMatch(request?.system ?? "", /Sueldo|3333|1111/);
    assert.doesNotMatch(`${request?.system} ${request?.user}`, /receipt\.jpg/);
    assert(request?.jsonSchema);
  });

  test("pide deducir la categoría y la etiqueta por el rubro del comercio", async () => {
    llm.replyWithJson(answer);

    await scan();

    const system = llm.requests[0]?.system ?? "";
    assert.match(system, /rubro/);
    assert.match(system, /Lider/);
    assert.match(system, /significado/);
    assert.match(system, /null solo si ninguna categoría tiene relación/);
  });

  test("traduce la respuesta a ids, fecha y monto en unidad menor", async () => {
    llm.replyWithJson(answer);

    const result = await scan();

    assert.deepEqual(result, {
      merchantName: "Jumbo",
      amountMinorUnits: 12990,
      currency: "CLP",
      date: new Date("2026-09-08T12:00:00.000Z"),
      dateRejected: false,
      categoryId: SUPERMARKET_ID,
      tagId: FRUIT_ID,
      unknownCategoryProposed: false,
    });
  });

  test("usa los decimales de la moneda de la familia", async () => {
    llm.replyWithJson({ ...answer, total: "12.5" });

    const result = await scan("USD");

    assert.equal(result.amountMinorUnits, 1250);
  });

  test("admite decimales en cero en una moneda sin unidad menor", async () => {
    llm.replyWithJson({ ...answer, total: "12990.00" });

    assert.equal((await scan()).amountMinorUnits, 12990);
  });

  test("deja sin monto un total ausente o que no se puede interpretar", async () => {
    for (const total of [null, "12.990", "-5", "0"]) {
      llm.replyWithJson({ ...answer, total });

      assert.equal((await scan()).amountMinorUnits, null, String(total));
    }
  });

  test("marca una categoría inventada y una fecha ausente o futura", async () => {
    llm.replyWithJson({ ...answer, categoryName: "Mascotas", date: "2027-01-01" });

    const result = await scan();

    assert.equal(result.categoryId, null);
    assert.equal(result.tagId, null);
    assert.equal(result.unknownCategoryProposed, true);
    assert.equal(result.date, null);
    assert.equal(result.dateRejected, true);
  });

  test("recorta un comercio demasiado largo y anula uno vacío", async () => {
    llm.replyWithJson({ ...answer, merchantName: "a".repeat(150) });
    llm.replyWithJson({ ...answer, merchantName: "   " });

    assert.equal((await scan()).merchantName?.length, 100);
    assert.equal((await scan()).merchantName, null);
  });

  test("rechaza como ilegible una respuesta que no cumple el formato", async () => {
    llm.replyWith("no es json");

    await assert.rejects(() => scan(), UnreadableReceiptError);
  });

  test("propaga la caída del proveedor", async () => {
    llm.failWith(new AIProviderUnavailableError("caído"));

    await assert.rejects(() => scan(), AIProviderUnavailableError);
  });
});
