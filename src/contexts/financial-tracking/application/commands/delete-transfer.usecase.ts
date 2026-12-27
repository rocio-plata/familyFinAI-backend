// src/contexts/financial-tracking/application/commands/delete-transfer.usecase.ts
import type { UnitOfWork } from "../../../../platform/db/unit-of-work.js";
import type { EventBus } from "../../../../platform/events/event-bus.js";
import type { GetFamilySummariesQuery } from "../../../family-access/application/queries/get-family-summaries.query.js";
import type { FinancialItemRepository } from "../../domain/repositories/financial-item.repository.js";
import type { TransferRepository } from "../../domain/repositories/transfer.repository.js";
import {
  loadTransferParts,
  lockLinkedTransfer,
  type ManageableTransferInput,
  requireManageableTransfer,
} from "../transfer-access.js";

/** Elimina las dos partes a la vez, o ninguna. */
class DeleteTransferUseCase {
  constructor(
    private readonly transferRepository: TransferRepository,
    private readonly itemRepository: FinancialItemRepository,
    private readonly getFamilySummariesQuery: GetFamilySummariesQuery,
    private readonly unitOfWork: UnitOfWork,
    private readonly eventBus: EventBus,
  ) {}

  async execute(input: ManageableTransferInput): Promise<void> {
    await requireManageableTransfer(this.transferRepository, this.getFamilySummariesQuery, input);

    const deleted = await this.unitOfWork.run(async (tx) => {
      const transfer = await lockLinkedTransfer(this.transferRepository, input.transferId, tx);
      const parts = await loadTransferParts(this.itemRepository, transfer, input.familyId, tx);
      await this.itemRepository.delete(parts.own.id, tx);
      await this.itemRepository.delete(parts.counterpart.id, tx);
      await this.transferRepository.delete(transfer.id, tx);
      return [parts.own, parts.counterpart];
    });

    for (const item of deleted) {
      item.markAsDeleted();
      for (const event of item.pullDomainEvents()) {
        await this.eventBus.publish(event);
      }
    }
  }
}

export { DeleteTransferUseCase };
