// src/contexts/financial-tracking/domain/repositories/transfer.repository.ts
import type { TransactionClient } from "../../../../platform/db/unit-of-work.js";
import type { Transfer } from "../entities/transfer.js";
import type { TransferId } from "../value-objects/transfer-id.js";

interface TransferRepository {
  /** Añade la transferencia, o devuelve `false` sin cambiar nada si ya hay una con ese id. */
  add(transfer: Transfer, tx?: TransactionClient): Promise<boolean>;
  /** Guarda los cambios de una transferencia existente. */
  save(transfer: Transfer, tx?: TransactionClient): Promise<void>;
  delete(id: TransferId, tx?: TransactionClient): Promise<void>;
  findById(id: TransferId, tx?: TransactionClient): Promise<Transfer | null>;
  /** Como `findById`, pero la bloquea hasta que termine la transacción. */
  findByIdForUpdate(id: TransferId, tx?: TransactionClient): Promise<Transfer | null>;
  findByIds(ids: TransferId[]): Promise<Transfer[]>;
}

export type { TransferRepository };
