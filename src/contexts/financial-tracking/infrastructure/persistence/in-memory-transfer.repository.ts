// src/contexts/financial-tracking/infrastructure/persistence/in-memory-transfer.repository.ts
import type { Transfer } from "../../domain/entities/transfer.js";
import type { TransferRepository } from "../../domain/repositories/transfer.repository.js";
import type { TransferId } from "../../domain/value-objects/transfer-id.js";

class InMemoryTransferRepository implements TransferRepository {
  private readonly transfers = new Map<string, Transfer>();

  async add(transfer: Transfer): Promise<boolean> {
    if (this.transfers.has(transfer.id.toString())) return false;
    this.transfers.set(transfer.id.toString(), transfer);
    return true;
  }

  async findById(id: TransferId): Promise<Transfer | null> {
    return this.transfers.get(id.toString()) ?? null;
  }

  async findByIds(ids: TransferId[]): Promise<Transfer[]> {
    return ids
      .map((id) => this.transfers.get(id.toString()))
      .filter((transfer): transfer is Transfer => transfer !== undefined);
  }
}

export { InMemoryTransferRepository };
