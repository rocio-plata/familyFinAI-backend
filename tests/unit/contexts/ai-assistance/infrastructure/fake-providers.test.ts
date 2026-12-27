// tests/unit/contexts/ai-assistance/infrastructure/fake-providers.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { UnparseableTextError } from "../../../../../src/contexts/ai-assistance/domain/errors/unparseable-text.error.js";
import { SuggestionGenerated } from "../../../../../src/contexts/ai-assistance/domain/events/suggestion-generated.event.js";
import type {
  ExpenseParsingCatalog,
  ExpenseParsingCatalogPort,
} from "../../../../../src/contexts/ai-assistance/domain/ports/expense-parsing-catalog.port.js";
import { SuggestionStatus } from "../../../../../src/contexts/ai-assistance/domain/value-objects/suggestion-status.js";
import { FakeNaturalLanguageParser } from "../../../../../src/contexts/ai-assistance/infrastructure/providers/fake-natural-language-parser.adapter.js";
import { FakeReceiptScanner } from "../../../../../src/contexts/ai-assistance/infrastructure/providers/fake-receipt-scanner.adapter.js";

const context = {
  familyId: "11111111-1111-4111-8111-111111111111",
  requestedBy: "22222222-2222-4222-8222-222222222222",
};

class CurrencyOnlyCatalog implements ExpenseParsingCatalogPort {
  constructor(private readonly currency: string) {}

  async load(): Promise<ExpenseParsingCatalog> {
    return { currency: this.currency, categories: [] };
  }
}

describe("FakeNaturalLanguageParser", () => {
  test("usa la moneda de la familia y guarda el monto en su unidad menor", async () => {
    const parser = new FakeNaturalLanguageParser(new CurrencyOnlyCatalog("USD"));

    const suggestion = await parser.parse("Pagué 15,99 en streaming", context);

    assert.equal(suggestion.suggestedAmount.minorUnits, 1599);
    assert.equal(suggestion.suggestedAmount.currency.toString(), "USD");
  });

  test("redondea los decimales en una moneda sin unidad menor", async () => {
    const parser = new FakeNaturalLanguageParser(new CurrencyOnlyCatalog("CLP"));

    const suggestion = await parser.parse("Pagué 15,99 en estacionamiento", context);

    assert.equal(suggestion.suggestedAmount.minorUnits, 16);
    assert(Number.isInteger(suggestion.suggestedAmount.minorUnits));
  });

  test("extrae un monto en formato chileno y crea una sugerencia pendiente", async () => {
    const parser = new FakeNaturalLanguageParser();

    const suggestion = await parser.parse("Gasté $25.000 en bencina", context);

    assert.equal(suggestion.suggestedAmount.amount, 25000);
    assert.equal(suggestion.suggestedAmount.currency.toString(), "CLP");
    assert.equal(suggestion.suggestedCategoryId, null);
    assert.equal(suggestion.status, SuggestionStatus.Pending);
    assert(suggestion.pullDomainEvents()[0] instanceof SuggestionGenerated);
  });

  test("rechaza texto sin un monto reconocible", async () => {
    const parser = new FakeNaturalLanguageParser();

    await assert.rejects(
      () => parser.parse("Hoy fui al supermercado", context),
      UnparseableTextError,
    );
  });

  test("propone una transferencia si el texto nombra otra familia", async () => {
    const parser = new FakeNaturalLanguageParser();
    const id = "88888888-8888-4888-8888-888888888888";
    const withCasa = { ...context, otherFamilies: [{ id, name: "Casa", currency: "CLP" }] };

    const sent = await parser.parse("Pasé 50.000 a casa", withCasa);
    assert.equal(sent.suggestedType, "EXPENSE");
    assert.equal(sent.transfer?.counterpartFamilyId, id);
    const received = await parser.parse("Recibí 50.000 de Casa", withCasa);
    assert.equal(received.suggestedType, "INCOME");
    assert.equal((await parser.parse("Gasté 50.000 en casacas", withCasa)).transfer, null);
  });
});

describe("FakeReceiptScanner", () => {
  const image = (reference: string) => ({
    reference,
    contentType: "image/jpeg",
    content: new Uint8Array([0xff, 0xd8, 0xff]),
  });

  test("devuelve un resultado determinista desde el nombre del archivo", async () => {
    const scanner = new FakeReceiptScanner();

    const result = await scanner.scan(image("receipts/jumbo-25000.jpg"), context);

    assert.equal(result.merchantName, "Jumbo");
    assert.equal(result.amountMinorUnits, 25000);
    assert.equal(result.currency, "CLP");
    assert(result.date instanceof Date);
    assert.equal(result.categoryId, null);
  });

  test("usa la moneda de la familia y guarda el monto en su unidad menor", async () => {
    const scanner = new FakeReceiptScanner(new CurrencyOnlyCatalog("USD"));

    const result = await scanner.scan(image("cafe-15,50.jpg"), context);

    assert.equal(result.currency, "USD");
    assert.equal(result.amountMinorUnits, 1550);
  });

  test("con un nombre genérico no inventa comercio y usa un monto fijo", async () => {
    const scanner = new FakeReceiptScanner();

    const result = await scanner.scan(image("receipt.jpg"), context);

    assert.equal(result.merchantName, null);
    assert.equal(result.amountMinorUnits, 1000);
  });
});
