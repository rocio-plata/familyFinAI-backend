// /src/contexts/family-access/domain/repositories/family.repository.ts

import type { TransactionClient } from "../../../../platform/db/unit-of-work.js";
import type { Family } from "../entities/family.js";
import type { FamilyId } from "../value-objects/family-id.js";
import type { UserId } from "../value-objects/user-id.js";

interface FamilyRepository {
  /** Guarda una familia nueva. */
  add(family: Family, tx?: TransactionClient): Promise<void>;
  /** Guarda los cambios de una existente; lanza `FamilyNotFoundError` si ya se eliminó. */
  save(family: Family, tx?: TransactionClient): Promise<void>;
  /** Elimina la familia con sus miembros, invitaciones y notificaciones. */
  delete(id: FamilyId, tx?: TransactionClient): Promise<void>;
  findById(id: FamilyId, tx?: TransactionClient): Promise<Family | null>;
  /** Como `findById`, pero la bloquea hasta que termine la transacción. */
  findByIdForUpdate(id: FamilyId, tx?: TransactionClient): Promise<Family | null>;
  findByIds(ids: FamilyId[]): Promise<Family[]>;
  findAllByMemberUserId(userId: UserId, tx?: TransactionClient): Promise<Family[]>;
}

export type { FamilyRepository };
