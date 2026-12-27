// src/contexts/financial-tracking/application/transfer-part-writer.ts
import type { TransactionClient, UnitOfWork } from "../../../platform/db/unit-of-work.js";
import type { GetFamilySummariesQuery } from "../../family-access/application/queries/get-family-summaries.query.js";
import type { FinancialItem } from "../domain/entities/financial-item.js";
import { ItemBelongsToTransferError } from "../domain/errors/item-belongs-to-transfer.error.js";
import { TransferNotFoundError } from "../domain/errors/transfer-not-found.error.js";
import type { TransferRepository } from "../domain/repositories/transfer.repository.js";
import type { TransferId } from "../domain/value-objects/transfer-id.js";
import { isLinked } from "./transfer-access.js";

/**
 * Protege los cambios de un solo movimiento. Si es parte de una transferencia, solo se permiten
 * cuando ya nadie pertenece a las dos familias, y el primero separa las partes para siempre.
 */
class TransferPartWriter {
  constructor(
    private readonly transferRepository: TransferRepository,
    private readonly getFamilySummariesQuery: GetFamilySummariesQuery,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async assertIndependent(item: FinancialItem): Promise<void> {
    if (!item.transferId) return;
    const transfer = await this.transferRepository.findById(item.transferId);
    if (!transfer) throw new TransferNotFoundError(item.transferId.toString());
    const families = await this.getFamilySummariesQuery.execute({
      familyIds: [transfer.sourceFamilyId, transfer.destinationFamilyId],
    });
    if (isLinked(transfer, families)) throw new ItemBelongsToTransferError(item.id.toString());
  }

  /** Guarda el cambio de `item` y, si era parte de una transferencia, deja constancia. */
  async write(item: FinancialItem, work: (tx?: TransactionClient) => Promise<void>): Promise<void> {
    const { transferId } = item;
    if (!transferId) return work();
    await this.unitOfWork.run(async (tx) => {
      await this.separate(transferId, tx);
      await work(tx);
    });
  }

  private async separate(transferId: TransferId, tx?: TransactionClient): Promise<void> {
    const transfer = await this.transferRepository.findByIdForUpdate(transferId, tx);
    if (!transfer) throw new TransferNotFoundError(transferId.toString());
    if (transfer.separatedAt !== null) return;
    transfer.separate(new Date());
    await this.transferRepository.save(transfer, tx);
  }
}

export { TransferPartWriter };
