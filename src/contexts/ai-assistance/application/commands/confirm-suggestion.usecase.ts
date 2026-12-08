// src/contexts/ai-assistance/application/commands/confirm-suggestion.usecase.ts
import type { EventBus } from "../../../../platform/events/event-bus.js";
import type { Currency } from "../../../../shared-kernel/domain/currency.js";
import { Money } from "../../../../shared-kernel/domain/money.js";
import { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import { UserId } from "../../../family-access/domain/value-objects/user-id.js";
import type { FinancialItem } from "../../../financial-tracking/domain/entities/financial-item.js";
import { CategoryId } from "../../../financial-tracking/domain/value-objects/category-id.js";
import { FinancialItemId } from "../../../financial-tracking/domain/value-objects/financial-item-id.js";
import type { Note } from "../../../financial-tracking/domain/value-objects/note.js";
import type { PaymentMethodId } from "../../../financial-tracking/domain/value-objects/payment-method-id.js";
import { TagId } from "../../../financial-tracking/domain/value-objects/tag-id.js";
import { Title } from "../../../financial-tracking/domain/value-objects/title.js";
import type { TransactionDate } from "../../../financial-tracking/domain/value-objects/transaction-date.js";
import { MerchantCategoryHistory } from "../../domain/entities/merchant-category-history.js";
import type { SuggestionEdits } from "../../domain/entities/suggestion-fields.js";
import { CategoryRequiredError } from "../../domain/errors/category-required.error.js";
import { SuggestionNotFoundError } from "../../domain/errors/suggestion-not-found.error.js";
import { SuggestionNotPendingError } from "../../domain/errors/suggestion-not-pending.error.js";
import { MerchantCategoryLearned } from "../../domain/events/merchant-category-learned.event.js";
import type { MerchantCategoryHistoryRepository } from "../../domain/repositories/merchant-category-history.repository.js";
import type {
  Suggestion,
  SuggestionRepository,
} from "../../domain/repositories/suggestion.repository.js";
import type { SuggestionId } from "../../domain/value-objects/suggestion-id.js";

type ConfirmedSuggestionCommand = {
  familyId: FamilyId;
  recordedBy: UserId;
  amount: Money;
  categoryId: CategoryId;
  tagId: TagId | null;
  title: Title;
  occurredOn: TransactionDate;
  paymentMethodId?: PaymentMethodId;
  note?: Note;
};

type CreateFinancialItemPort = {
  execute(command: ConfirmedSuggestionCommand): Promise<FinancialItem>;
};

/** Recupera el movimiento creado por una confirmación previa (GetFinancialItemQuery). */
type FinancialItemLookupPort = {
  execute(input: { familyId: FamilyId; itemId: FinancialItemId }): Promise<FinancialItem | null>;
};

/**
 * Ediciones del usuario. El monto llega en unidades menores; sin `currency` se usa la moneda
 * de la sugerencia (que es la de la familia).
 */
type ConfirmSuggestionEdits = Omit<SuggestionEdits, "amount"> & {
  amount?: number;
  currency?: Currency;
};

type ConfirmSuggestionInput = {
  familyId: FamilyId;
  requestedBy: UserId;
  suggestionId: SuggestionId;
  edits: ConfirmSuggestionEdits;
  paymentMethodId?: PaymentMethodId;
  note?: Note;
};

class ConfirmSuggestionUseCase {
  constructor(
    private readonly suggestionRepository: SuggestionRepository,
    private readonly createFinancialItem: CreateFinancialItemPort,
    private readonly financialItemLookup: FinancialItemLookupPort,
    private readonly merchantHistoryRepository: MerchantCategoryHistoryRepository,
    private readonly eventBus: EventBus,
  ) {}

  async execute(input: ConfirmSuggestionInput): Promise<FinancialItem> {
    const suggestion = await this.suggestionRepository.findById(input.suggestionId);
    if (!suggestion || suggestion.familyId !== input.familyId.toString()) {
      throw new SuggestionNotFoundError(input.suggestionId.toString());
    }

    if (suggestion.confirmedItemId !== null) return this.replay(suggestion);

    const confirmed = suggestion.confirm(toSuggestionEdits(suggestion, input.edits));
    if (!confirmed.categoryId) throw new CategoryRequiredError();
    const categoryId = CategoryId.of(confirmed.categoryId ?? "");
    const tagId = confirmed.tagId === null ? null : TagId.of(confirmed.tagId);
    const title = Title.of(confirmed.title ?? "");

    const item = await this.createFinancialItem.execute({
      familyId: FamilyId.of(confirmed.familyId),
      recordedBy: UserId.of(confirmed.requestedBy),
      amount: confirmed.amount,
      categoryId,
      tagId,
      title,
      occurredOn: confirmed.occurredOn,
      ...(input.paymentMethodId ? { paymentMethodId: input.paymentMethodId } : {}),
      ...(input.note ? { note: input.note } : {}),
    });

    suggestion.recordConfirmedItem(item.id.toString());
    await this.suggestionRepository.save(suggestion);

    if (confirmed.source === "RECEIPT" && confirmed.merchantName && "merchantName" in suggestion) {
      const merchantName = suggestion.merchantName;
      const history = await this.merchantHistoryRepository.findByMerchant(
        confirmed.familyId,
        merchantName,
      );
      if (history) {
        history.reinforce(confirmed.categoryId ?? "", confirmed.tagId);
        await this.merchantHistoryRepository.save(history);
      } else {
        const newHistory = MerchantCategoryHistory.create({
          familyId: confirmed.familyId,
          merchantName,
          categoryId: confirmed.categoryId ?? "",
          tagId: confirmed.tagId,
        });
        await this.merchantHistoryRepository.save(newHistory);
      }
      await this.eventBus.publish(
        new MerchantCategoryLearned(
          confirmed.familyId,
          merchantName,
          confirmed.categoryId ?? "",
          confirmed.tagId,
        ),
      );
    }

    for (const event of suggestion.pullDomainEvents()) {
      await this.eventBus.publish(event);
    }
    return item;
  }

  /** Reintento de una confirmación ya hecha: devuelve el mismo movimiento sin crear otro. */
  private async replay(suggestion: Suggestion): Promise<FinancialItem> {
    const item = await this.financialItemLookup.execute({
      familyId: FamilyId.of(suggestion.familyId),
      itemId: FinancialItemId.of(suggestion.confirmedItemId ?? ""),
    });
    if (!item) throw new SuggestionNotPendingError();
    return item;
  }
}

function toSuggestionEdits(suggestion: Suggestion, edits: ConfirmSuggestionEdits): SuggestionEdits {
  const { amount, currency, ...rest } = edits;
  if (amount === undefined) return rest;
  return {
    ...rest,
    amount: Money.ofMinor(amount, currency ?? suggestion.suggestedAmount.currency),
  };
}

export type {
  ConfirmedSuggestionCommand,
  ConfirmSuggestionEdits,
  ConfirmSuggestionInput,
  CreateFinancialItemPort,
  FinancialItemLookupPort,
};
export { ConfirmSuggestionUseCase };
