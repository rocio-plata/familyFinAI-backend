// src/contexts/financial-tracking/domain/repositories/transfer.repository.ts
import type { TransactionClient } from "../../../../platform/db/unit-of-work.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { UserId } from "../../../family-access/domain/value-objects/user-id.js";
import type { Transfer } from "../entities/transfer.js";
import type { TransferId } from "../value-objects/transfer-id.js";

type LatestTransferCriteria = {
  sourceFamilyId: FamilyId;
  destinationFamilyId: FamilyId;
  createdBy: UserId;
};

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
  /** Todas las de una familia, bloqueadas en un orden fijo hasta que termine la transacción. */
  findByFamilyIdForUpdate(familyId: FamilyId, tx?: TransactionClient): Promise<Transfer[]>;
  /** La de fecha más reciente sin separar; con la misma fecha, la última registrada. */
  findLatest(criteria: LatestTransferCriteria): Promise<Transfer | null>;
}

export type { LatestTransferCriteria, TransferRepository };
