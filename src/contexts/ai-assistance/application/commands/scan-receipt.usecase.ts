// src/contexts/ai-assistance/application/commands/scan-receipt.usecase.ts

import type { EventBus } from "../../../../platform/events/event-bus.js";
import { Currency } from "../../../../shared-kernel/domain/currency.js";
import { Money } from "../../../../shared-kernel/domain/money.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { UserId } from "../../../family-access/domain/value-objects/user-id.js";
import { TransactionDate } from "../../../financial-tracking/domain/value-objects/transaction-date.js";
import { ReceiptSuggestion } from "../../domain/entities/receipt-suggestion.js";
import { UnreadableReceiptError } from "../../domain/errors/unreadable-receipt.error.js";
import type { ExpenseParsingCatalogPort } from "../../domain/ports/expense-parsing-catalog.port.js";
import type { FamilyContext } from "../../domain/ports/natural-language-parser.port.js";
import type { ReceiptImage, ReceiptScannerPort } from "../../domain/ports/receipt-scanner.port.js";
import type { MerchantCategoryHistoryRepository } from "../../domain/repositories/merchant-category-history.repository.js";
import type { SuggestionRepository } from "../../domain/repositories/suggestion.repository.js";
import { MerchantName } from "../../domain/value-objects/merchant-name.js";
import { ReceiptImageRef } from "../../domain/value-objects/receipt-image-ref.js";
import { SuggestionType } from "../../domain/value-objects/suggestion-type.js";
import type { AiUsagePolicy } from "../services/ai-usage-policy.js";
import { deriveReceiptConfidence } from "../services/receipt-confidence.js";

const UNKNOWN_MERCHANT = "Comercio desconocido";

type ScanReceiptInput = {
  familyId: FamilyId;
  requestedBy: UserId;
  image: ReceiptImage;
};

class ScanReceiptUseCase {
  constructor(
    private readonly scanner: ReceiptScannerPort,
    private readonly merchantHistoryRepository: MerchantCategoryHistoryRepository,
    private readonly catalogPort: ExpenseParsingCatalogPort,
    private readonly suggestionRepository: SuggestionRepository,
    private readonly eventBus: EventBus,
    private readonly usagePolicy?: AiUsagePolicy,
  ) {}

  async execute(input: ScanReceiptInput): Promise<ReceiptSuggestion> {
    await this.usagePolicy?.assertAvailable(input.requestedBy.toString());
    const context: FamilyContext = {
      familyId: input.familyId.toString(),
      requestedBy: input.requestedBy.toString(),
    };
    const scan = await this.scanner.scan(input.image, context);
    if (scan.amountMinorUnits === null || scan.amountMinorUnits <= 0) {
      throw new UnreadableReceiptError();
    }

    const merchantName = MerchantName.create(scan.merchantName ?? UNKNOWN_MERCHANT);
    // lo que la familia confirmó antes para este comercio pesa más que lo que propone el modelo
    const learned = scan.merchantName
      ? await this.findLearnedCategory(context.familyId, merchantName)
      : null;
    const categoryId = learned ? learned.categoryId : scan.categoryId;
    const tagId = learned ? learned.tagId : scan.tagId;

    const suggestion = ReceiptSuggestion.fromScan({
      familyId: context.familyId,
      requestedBy: context.requestedBy,
      receiptImageRef: ReceiptImageRef.create(input.image.reference),
      merchantName,
      suggestedAmount: Money.ofMinor(scan.amountMinorUnits, Currency.of(scan.currency)),
      suggestedCategoryId: categoryId,
      suggestedTagId: tagId,
      suggestedDate: TransactionDate.of(scan.date ?? new Date()),
      confidence: deriveReceiptConfidence({
        categoryResolved: categoryId !== null,
        tagResolved: tagId !== null,
        merchantRecognized: scan.merchantName !== null,
        unknownCategoryProposed: scan.unknownCategoryProposed,
        dateRejected: scan.dateRejected,
      }),
      suggestedTitle: merchantName.toString(),
    });

    await this.suggestionRepository.save(suggestion);
    await this.usagePolicy?.consume(input.requestedBy.toString());
    for (const event of suggestion.pullDomainEvents()) {
      await this.eventBus.publish(event);
    }
    return suggestion;
  }

  /** Solo vale si la categoría sigue activa y es de gasto; si no, confirmar fallaría. */
  private async findLearnedCategory(familyId: string, merchantName: MerchantName) {
    const history = await this.merchantHistoryRepository.findByMerchant(familyId, merchantName);
    if (!history) return null;
    const catalog = await this.catalogPort.load(familyId);
    const category = catalog.categories.find(
      (candidate) =>
        candidate.id === history.categoryId && candidate.type === SuggestionType.Expense,
    );
    if (!category) return null;
    const tag = category.tags.find((candidate) => candidate.id === history.tagId);
    return { categoryId: category.id, tagId: tag?.id ?? null };
  }
}

export type { ScanReceiptInput };
export { ScanReceiptUseCase };
