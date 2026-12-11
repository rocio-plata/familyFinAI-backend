// tests/unit/contexts/ai-assistance/application/scan-receipt.usecase.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { ScanReceiptUseCase } from "../../../../../src/contexts/ai-assistance/application/commands/scan-receipt.usecase.js";
import { MerchantCategoryHistory } from "../../../../../src/contexts/ai-assistance/domain/entities/merchant-category-history.js";
import { UnreadableReceiptError } from "../../../../../src/contexts/ai-assistance/domain/errors/unreadable-receipt.error.js";
import { SuggestionGenerated } from "../../../../../src/contexts/ai-assistance/domain/events/suggestion-generated.event.js";
import type {
  ReceiptImage,
  ReceiptScannerPort,
  ReceiptScanResult,
} from "../../../../../src/contexts/ai-assistance/domain/ports/receipt-scanner.port.js";
import { MerchantName } from "../../../../../src/contexts/ai-assistance/domain/value-objects/merchant-name.js";
import { FamilyId } from "../../../../../src/contexts/family-access/domain/value-objects/family-id.js";
import { UserId } from "../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { FakeEventBus } from "../../../shared/doubles/fake-event-bus.js";
import { InMemoryMerchantCategoryHistoryRepository } from "../doubles/in-memory-merchant-category-history.repository.js";
import { InMemorySuggestionRepository } from "../doubles/in-memory-suggestion.repository.js";
import {
  FRUIT_ID,
  StaticParsingCatalog,
  SUPERMARKET_ID,
} from "../doubles/static-parsing-catalog.js";

const familyId = FamilyId.of("11111111-1111-4111-8111-111111111111");
const image: ReceiptImage = {
  reference: "receipt.jpg",
  contentType: "image/jpeg",
  content: new Uint8Array([0xff, 0xd8, 0xff]),
};

class StubReceiptScanner implements ReceiptScannerPort {
  result: ReceiptScanResult = {
    merchantName: "Jumbo",
    amountMinorUnits: 25000,
    currency: "CLP",
    date: new Date("2026-09-01T12:00:00.000Z"),
    dateRejected: false,
    categoryId: SUPERMARKET_ID,
    tagId: FRUIT_ID,
    unknownCategoryProposed: false,
  };

  async scan(): Promise<ReceiptScanResult> {
    return this.result;
  }
}

describe("ScanReceiptUseCase", () => {
  let scanner: StubReceiptScanner;
  let history: InMemoryMerchantCategoryHistoryRepository;
  let eventBus: FakeEventBus;
  let useCase: ScanReceiptUseCase;

  beforeEach(() => {
    scanner = new StubReceiptScanner();
    history = new InMemoryMerchantCategoryHistoryRepository();
    eventBus = new FakeEventBus();
    useCase = new ScanReceiptUseCase(
      scanner,
      history,
      new StaticParsingCatalog(),
      new InMemorySuggestionRepository(),
      eventBus,
    );
  });

  const execute = () => useCase.execute({ familyId, requestedBy: UserId.generate(), image });

  const learn = (categoryId: string, tagId: string | null) =>
    history.save(
      MerchantCategoryHistory.create({
        familyId: familyId.toString(),
        merchantName: MerchantName.create("Jumbo"),
        categoryId,
        tagId,
      }),
    );

  test("crea la sugerencia con lo leído y publica el evento", async () => {
    const suggestion = await execute();

    assert.equal(suggestion.merchantName.toString(), "Jumbo");
    assert.equal(suggestion.suggestedAmount.minorUnits, 25000);
    assert.equal(suggestion.suggestedCategoryId, SUPERMARKET_ID);
    assert.equal(suggestion.suggestedTagId, FRUIT_ID);
    assert.equal(suggestion.confidence.value, 0.95);
    assert(eventBus.publishedEvents[0] instanceof SuggestionGenerated);
  });

  test("prefiere la categoría que la familia confirmó antes para ese comercio", async () => {
    scanner.result = { ...scanner.result, categoryId: null, tagId: null };
    await learn(SUPERMARKET_ID, FRUIT_ID);

    const suggestion = await execute();

    assert.equal(suggestion.suggestedCategoryId, SUPERMARKET_ID);
    assert.equal(suggestion.suggestedTagId, FRUIT_ID);
  });

  test("ignora el historial que apunta a una categoría que ya no está activa", async () => {
    await learn("99999999-9999-4999-8999-999999999999", null);

    const suggestion = await execute();

    assert.equal(suggestion.suggestedCategoryId, SUPERMARKET_ID);
    assert.equal(suggestion.suggestedTagId, FRUIT_ID);
  });

  test("descarta del historial una etiqueta que ya no está activa", async () => {
    await learn(SUPERMARKET_ID, "99999999-9999-4999-8999-999999999999");

    const suggestion = await execute();

    assert.equal(suggestion.suggestedTagId, null);
  });

  test("sin comercio usa un nombre genérico y no consulta el historial", async () => {
    scanner.result = { ...scanner.result, merchantName: null, categoryId: null, tagId: null };
    await history.save(
      MerchantCategoryHistory.create({
        familyId: familyId.toString(),
        merchantName: MerchantName.create("Comercio desconocido"),
        categoryId: SUPERMARKET_ID,
        tagId: null,
      }),
    );

    const suggestion = await execute();

    assert.equal(suggestion.merchantName.toString(), "Comercio desconocido");
    assert.equal(suggestion.suggestedCategoryId, null);
    assert.equal(suggestion.confidence.value, 0.5);
  });

  test("baja la confianza si la fecha no se leyó o la categoría no existe", async () => {
    scanner.result = {
      ...scanner.result,
      date: null,
      dateRejected: true,
      categoryId: null,
      tagId: null,
      unknownCategoryProposed: true,
    };

    const suggestion = await execute();

    assert.equal(suggestion.confidence.value, 0.4);
  });

  test("rechaza un resultado sin monto", async () => {
    scanner.result = { ...scanner.result, amountMinorUnits: null };

    await assert.rejects(execute, UnreadableReceiptError);
  });
});
