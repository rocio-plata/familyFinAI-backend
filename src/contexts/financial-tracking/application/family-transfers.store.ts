// src/contexts/financial-tracking/application/family-transfers.store.ts
import type { TransactionClient } from "../../../platform/db/unit-of-work.js";
import type {
  DeletedFamily,
  FamilyDataStore,
} from "../../family-access/domain/ports/family-data-store.port.js";
import type { FinancialItemRepository } from "../domain/repositories/financial-item.repository.js";
import type { TransferRepository } from "../domain/repositories/transfer.repository.js";

/**
 * Transferencias de una familia que se elimina: la parte de la otra familia es suya y se conserva
 * como un movimiento normal. Va antes que los demás movimientos.
 */
class FamilyTransfersStore implements FamilyDataStore {
  constructor(
    private readonly transferRepository: TransferRepository,
    private readonly itemRepository: FinancialItemRepository,
  ) {}

  async count() {
    // las cuenta el almacén de movimientos, con una sola consulta
    return {};
  }

  async erase(family: DeletedFamily, tx?: TransactionClient): Promise<void> {
    for (const transfer of await this.transferRepository.findByFamilyIdForUpdate(family.id, tx)) {
      const parts = await this.itemRepository.findByTransferId(transfer.id, tx);
      const own = parts.filter((part) => part.familyId.equals(family.id));
      for (const part of own) await this.itemRepository.delete(part.id, tx);

      if (own.length === parts.length) {
        await this.transferRepository.delete(transfer.id, tx);
      } else {
        transfer.markFamilyDeleted(family.name, new Date());
        await this.transferRepository.save(transfer, tx);
      }
    }
  }
}

export { FamilyTransfersStore };
