// src/contexts/ai-assistance/domain/ports/receipt-scanner.port.ts
import type { FamilyContext } from "./natural-language-parser.port.js";

type ReceiptImage = {
  /** Nombre de archivo que envía el cliente; la imagen no se almacena. */
  reference: string;
  contentType: string;
  content: Uint8Array;
};

type ReceiptScanResult = {
  /** `null`: no se reconoce el comercio. */
  merchantName: string | null;
  /** En la unidad menor de `currency`; `null`: no se pudo leer el total. */
  amountMinorUnits: number | null;
  /** Moneda de la familia. */
  currency: string;
  date: Date | null;
  /** La fecha leída falta, es inválida o es futura. */
  dateRejected: boolean;
  categoryId: string | null;
  tagId: string | null;
  /** Se propuso una categoría que la familia no tiene. */
  unknownCategoryProposed: boolean;
};

interface ReceiptScannerPort {
  scan(image: ReceiptImage, context: FamilyContext): Promise<ReceiptScanResult>;
}

export type { ReceiptImage, ReceiptScannerPort, ReceiptScanResult };
