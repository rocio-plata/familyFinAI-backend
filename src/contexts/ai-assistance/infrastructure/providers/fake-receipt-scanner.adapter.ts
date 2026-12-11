// src/contexts/ai-assistance/infrastructure/providers/fake-receipt-scanner.adapter.ts
import { Currency } from "../../../../shared-kernel/domain/currency.js";
import type { ExpenseParsingCatalogPort } from "../../domain/ports/expense-parsing-catalog.port.js";
import type { FamilyContext } from "../../domain/ports/natural-language-parser.port.js";
import type {
  ReceiptImage,
  ReceiptScannerPort,
  ReceiptScanResult,
} from "../../domain/ports/receipt-scanner.port.js";

/** Monto (en unidad menor) cuando el nombre del archivo no trae uno. */
const DEFAULT_MINOR_UNITS = 1000;

/** Doble determinista para desarrollo y tests: no mira la imagen, solo el nombre del archivo. */
class FakeReceiptScanner implements ReceiptScannerPort {
  constructor(private readonly catalogPort?: ExpenseParsingCatalogPort) {}

  async scan(image: ReceiptImage, context: FamilyContext): Promise<ReceiptScanResult> {
    const catalog = await this.catalogPort?.load(context.familyId);
    const currency = Currency.of(catalog?.currency ?? "CLP");
    const fileName = image.reference.split("/").pop() ?? "";
    const withoutExtension = fileName.replace(/\.[^.]+$/, "");
    const amountMatch = withoutExtension.match(/(?:^|[-_])(\d+(?:[.,]\d{1,2})?)(?:$|[-_])/);
    const amount = amountMatch?.[1]
      ? Math.round(Number(amountMatch[1].replace(",", ".")) * 10 ** currency.exponent)
      : DEFAULT_MINOR_UNITS;
    const merchantPart = withoutExtension
      .replace(/[-_]\d+(?:[.,]\d{1,2})?$/, "")
      .replace(/[-_]+/g, " ")
      .trim();
    const merchantName =
      merchantPart && !/^(receipt|recibo|image|imagen)$/i.test(merchantPart)
        ? merchantPart.charAt(0).toUpperCase() + merchantPart.slice(1)
        : null;

    return {
      merchantName,
      amountMinorUnits: amount,
      currency: currency.toString(),
      date: new Date(),
      dateRejected: false,
      categoryId: null,
      tagId: null,
      unknownCategoryProposed: false,
    };
  }
}

export { FakeReceiptScanner };
