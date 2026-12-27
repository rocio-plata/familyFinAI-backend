// src/contexts/ai-assistance/application/commands/confirm-suggestion.usecase.ts
import type { EventBus } from "../../../../platform/events/event-bus.js";
import type { Currency } from "../../../../shared-kernel/domain/currency.js";
import { Money } from "../../../../shared-kernel/domain/money.js";
import { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import { UserId } from "../../../family-access/domain/value-objects/user-id.js";
import type {
  CreateTransferInput,
  TransferPartInput,
} from "../../../financial-tracking/application/commands/create-transfer.usecase.js";
import type {
  ManageableTransferInput,
  TransferParts,
} from "../../../financial-tracking/application/transfer-access.js";
import type { FinancialItem } from "../../../financial-tracking/domain/entities/financial-item.js";
import { CategoryId } from "../../../financial-tracking/domain/value-objects/category-id.js";
import { FinancialItemId } from "../../../financial-tracking/domain/value-objects/financial-item-id.js";
import type { Note } from "../../../financial-tracking/domain/value-objects/note.js";
import type { PaymentMethodId } from "../../../financial-tracking/domain/value-objects/payment-method-id.js";
import { TagId } from "../../../financial-tracking/domain/value-objects/tag-id.js";
import { Title } from "../../../financial-tracking/domain/value-objects/title.js";
import type { TransactionDate } from "../../../financial-tracking/domain/value-objects/transaction-date.js";
import type { TransferDirection } from "../../../financial-tracking/domain/value-objects/transfer-direction.js";
import { TransferId } from "../../../financial-tracking/domain/value-objects/transfer-id.js";
import type { ConfirmedSuggestion } from "../../domain/entities/confirmed-suggestion.js";
import { MerchantCategoryHistory } from "../../domain/entities/merchant-category-history.js";
import type { SuggestionEdits } from "../../domain/entities/suggestion-fields.js";
import { CategoryRequiredError } from "../../domain/errors/category-required.error.js";
import { SuggestionNotFoundError } from "../../domain/errors/suggestion-not-found.error.js";
import { SuggestionNotPendingError } from "../../domain/errors/suggestion-not-pending.error.js";
import { TransferFromReceiptError } from "../../domain/errors/transfer-from-receipt.error.js";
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

type CreateTransferPort = {
  execute(input: CreateTransferInput): Promise<TransferParts>;
};

/** Recupera las dos partes creadas por una confirmación previa (GetTransferQuery). */
type TransferLookupPort = {
  execute(input: ManageableTransferInput): Promise<TransferParts>;
};

/** Lo que la persona revisó de la otra familia; los demás campos son los de la suya. */
type ConfirmTransferInput = {
  /** Sentido visto desde la familia de la sugerencia. */
  direction: TransferDirection;
  counterpartFamilyId: FamilyId;
  counterpart: TransferPartInput;
};

/** El movimiento de la familia y, si se confirmó como transferencia, sus dos partes. */
type ConfirmedResult = {
  item: FinancialItem;
  transfer: TransferParts | null;
};

/**
 * Ediciones del usuario. El monto llega en unidades menores; sin `currency` se usa la moneda
 * de la sugerencia (que es la de la familia).
 */
type ConfirmSuggestionEdits = Omit<SuggestionEdits, "amount"> & {
  amount?: number;
  currency?: Currency;
};

/** Una transferencia necesita el medio de pago de las dos partes. */
type ConfirmationKind =
  | { paymentMethodId?: PaymentMethodId; transfer?: undefined }
  | { paymentMethodId: PaymentMethodId; transfer: ConfirmTransferInput };

type ConfirmSuggestionInput = {
  familyId: FamilyId;
  requestedBy: UserId;
  suggestionId: SuggestionId;
  edits: ConfirmSuggestionEdits;
  note?: Note;
} & ConfirmationKind;

class ConfirmSuggestionUseCase {
  constructor(
    private readonly suggestionRepository: SuggestionRepository,
    private readonly createFinancialItem: CreateFinancialItemPort,
    private readonly financialItemLookup: FinancialItemLookupPort,
    private readonly merchantHistoryRepository: MerchantCategoryHistoryRepository,
    private readonly eventBus: EventBus,
    private readonly createTransfer: CreateTransferPort,
    private readonly transferLookup: TransferLookupPort,
  ) {}

  async execute(input: ConfirmSuggestionInput): Promise<ConfirmedResult> {
    const suggestion = await this.suggestionRepository.findById(input.suggestionId);
    if (
      !suggestion ||
      suggestion.familyId !== input.familyId.toString() ||
      suggestion.requestedBy !== input.requestedBy.toString()
    ) {
      throw new SuggestionNotFoundError(input.suggestionId.toString());
    }

    if (input.transfer && "merchantName" in suggestion) throw new TransferFromReceiptError();
    if (suggestion.confirmedItemId !== null) return this.replay(suggestion);

    const confirmed = suggestion.confirm(toSuggestionEdits(suggestion, input.edits));
    const result = await this.record(input, confirmed);

    suggestion.recordConfirmedItem(result.item.id.toString());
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
    return result;
  }

  private async record(
    input: ConfirmSuggestionInput,
    confirmed: ConfirmedSuggestion,
  ): Promise<ConfirmedResult> {
    if (!confirmed.categoryId) throw new CategoryRequiredError();
    const categoryId = CategoryId.of(confirmed.categoryId);
    const tagId = confirmed.tagId === null ? null : TagId.of(confirmed.tagId);
    const common = {
      familyId: FamilyId.of(confirmed.familyId),
      amount: confirmed.amount,
      title: Title.of(confirmed.title ?? ""),
      occurredOn: confirmed.occurredOn,
    };

    if (input.transfer) {
      const transfer = await this.createTransfer.execute({
        ...common,
        // con el id de la sugerencia, un reintento no duplica aunque esta no llegara a guardarse
        id: TransferId.of(confirmed.id.toString()),
        requestedBy: UserId.of(confirmed.requestedBy),
        direction: input.transfer.direction,
        counterpartFamilyId: input.transfer.counterpartFamilyId,
        note: input.note ?? null,
        own: { categoryId, tagId, paymentMethodId: input.paymentMethodId },
        counterpart: input.transfer.counterpart,
      });
      return { item: transfer.own, transfer };
    }

    const item = await this.createFinancialItem.execute({
      ...common,
      recordedBy: UserId.of(confirmed.requestedBy),
      categoryId,
      tagId,
      ...(input.paymentMethodId ? { paymentMethodId: input.paymentMethodId } : {}),
      ...(input.note ? { note: input.note } : {}),
    });
    return { item, transfer: null };
  }

  /** Reintento de una confirmación ya hecha: devuelve lo mismo sin crear nada más. */
  private async replay(suggestion: Suggestion): Promise<ConfirmedResult> {
    const familyId = FamilyId.of(suggestion.familyId);
    const item = await this.financialItemLookup.execute({
      familyId,
      itemId: FinancialItemId.of(suggestion.confirmedItemId ?? ""),
    });
    if (!item) throw new SuggestionNotPendingError();
    if (!item.transferId) return { item, transfer: null };

    const transfer = await this.transferLookup.execute({
      familyId,
      transferId: item.transferId,
      requestedBy: UserId.of(suggestion.requestedBy),
    });
    return { item, transfer };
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
  ConfirmationKind,
  ConfirmedResult,
  ConfirmedSuggestionCommand,
  ConfirmSuggestionEdits,
  ConfirmSuggestionInput,
  ConfirmTransferInput,
  CreateFinancialItemPort,
  CreateTransferPort,
  FinancialItemLookupPort,
  TransferLookupPort,
};
export { ConfirmSuggestionUseCase };
