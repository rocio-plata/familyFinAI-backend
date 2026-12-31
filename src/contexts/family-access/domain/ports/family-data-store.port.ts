// src/contexts/family-access/domain/ports/family-data-store.port.ts
import type { TransactionClient } from "../../../../platform/db/unit-of-work.js";
import type { FamilyId } from "../value-objects/family-id.js";

/** Cuánto se pierde al eliminar una familia. */
type FamilyContents = {
  items: number;
  budgets: number;
  categories: number;
  paymentMethods: number;
  /** Transferencias cuya otra parte se conserva en su familia. */
  transfers: number;
};

type DeletedFamily = { id: FamilyId; name: string };

/** Los datos que un contexto guarda de cada familia. Lo implementa el contexto que los tiene. */
interface FamilyDataStore {
  /** Solo las cantidades que conoce. */
  count(familyId: FamilyId): Promise<Partial<FamilyContents>>;
  /** Los borra todos dentro de la transacción que elimina la familia, ya bloqueada. */
  erase(family: DeletedFamily, tx?: TransactionClient): Promise<void>;
}

export type { DeletedFamily, FamilyContents, FamilyDataStore };
