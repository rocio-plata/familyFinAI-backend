// src/contexts/financial-tracking/infrastructure/persistence/in-memory-transfer.repository.ts

import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { Transfer } from "../../domain/entities/transfer.js";
import type { FinancialItemRepository } from "../../domain/repositories/financial-item.repository.js";
import type {
  LatestTransferCriteria,
  TransferRepository,
} from "../../domain/repositories/transfer.repository.js";
import type { TransferId } from "../../domain/value-objects/transfer-id.js";

class InMemoryTransferRepository implements TransferRepository {
  private readonly transfers = new Map<string, Transfer>();

  /** Los movimientos tienen la fecha de cada transferencia, que ordena `findLatest`. */
  constructor(private readonly items: Pick<FinancialItemRepository, "findByTransferId">) {}

  async add(transfer: Transfer): Promise<boolean> {
    if (this.transfers.has(transfer.id.toString())) return false;
    this.transfers.set(transfer.id.toString(), transfer);
    return true;
  }

  async save(transfer: Transfer): Promise<void> {
    this.transfers.set(transfer.id.toString(), transfer);
  }

  async delete(id: TransferId): Promise<void> {
    this.transfers.delete(id.toString());
  }

  async findById(id: TransferId): Promise<Transfer | null> {
    return this.transfers.get(id.toString()) ?? null;
  }

  async findByIdForUpdate(id: TransferId): Promise<Transfer | null> {
    return this.findById(id);
  }

  async findByIds(ids: TransferId[]): Promise<Transfer[]> {
    return ids
      .map((id) => this.transfers.get(id.toString()))
      .filter((transfer): transfer is Transfer => transfer !== undefined);
  }

  async findByFamilyIdForUpdate(familyId: FamilyId): Promise<Transfer[]> {
    return [...this.transfers.values()].filter((transfer) => transfer.involves(familyId));
  }

  async findLatest(criteria: LatestTransferCriteria): Promise<Transfer | null> {
    const candidates = [...this.transfers.values()].filter(
      (transfer) =>
        transfer.sourceFamilyId.equals(criteria.sourceFamilyId) &&
        transfer.destinationFamilyId.equals(criteria.destinationFamilyId) &&
        transfer.createdBy.equals(criteria.createdBy) &&
        transfer.separatedAt === null,
    );
    const dated = await Promise.all(
      candidates.map(async (transfer) => {
        const [item] = await this.items.findByTransferId(transfer.id);
        return { transfer, occurredOn: item?.occurredOn.value.getTime() ?? 0 };
      }),
    );
    dated.sort(
      (a, b) =>
        b.occurredOn - a.occurredOn ||
        b.transfer.createdAt.getTime() - a.transfer.createdAt.getTime(),
    );
    return dated[0]?.transfer ?? null;
  }
}

export { InMemoryTransferRepository };
