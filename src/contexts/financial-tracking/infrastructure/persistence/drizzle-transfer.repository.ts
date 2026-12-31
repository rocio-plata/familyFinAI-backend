// src/contexts/financial-tracking/infrastructure/persistence/drizzle-transfer.repository.ts
import { and, asc, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "../../../../platform/db/connection.js";
import type { TransactionClient } from "../../../../platform/db/unit-of-work.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import { Transfer } from "../../domain/entities/transfer.js";
import type {
  LatestTransferCriteria,
  TransferRepository,
} from "../../domain/repositories/transfer.repository.js";
import type { TransferId } from "../../domain/value-objects/transfer-id.js";
import { financialItems, transfers } from "./schema.js";

class DrizzleTransferRepository implements TransferRepository {
  async add(transfer: Transfer, tx?: TransactionClient): Promise<boolean> {
    // ante dos peticiones simultáneas con el mismo id, la segunda espera a la primera y no inserta
    const inserted = await (tx ?? db)
      .insert(transfers)
      .values({
        id: transfer.id.toString(),
        sourceFamilyId: transfer.sourceFamilyId.toString(),
        destinationFamilyId: transfer.destinationFamilyId.toString(),
        createdBy: transfer.createdBy.toString(),
        separatedAt: transfer.separatedAt,
        deletedFamilyName: transfer.deletedFamilyName,
        createdAt: transfer.createdAt,
      })
      .onConflictDoNothing({ target: transfers.id })
      .returning({ id: transfers.id });
    return inserted.length > 0;
  }

  async save(transfer: Transfer, tx?: TransactionClient): Promise<void> {
    await (tx ?? db)
      .update(transfers)
      .set({
        separatedAt: transfer.separatedAt,
        deletedFamilyName: transfer.deletedFamilyName,
      })
      .where(eq(transfers.id, transfer.id.toString()));
  }

  async delete(id: TransferId, tx?: TransactionClient): Promise<void> {
    await (tx ?? db).delete(transfers).where(eq(transfers.id, id.toString()));
  }

  async findById(id: TransferId, tx?: TransactionClient): Promise<Transfer | null> {
    const [row] = await (tx ?? db)
      .select()
      .from(transfers)
      .where(eq(transfers.id, id.toString()))
      .limit(1);
    return row ? Transfer.reconstitute(row) : null;
  }

  async findByIdForUpdate(id: TransferId, tx?: TransactionClient): Promise<Transfer | null> {
    const [row] = await (tx ?? db)
      .select()
      .from(transfers)
      .where(eq(transfers.id, id.toString()))
      .for("update");
    return row ? Transfer.reconstitute(row) : null;
  }

  async findByIds(ids: TransferId[]): Promise<Transfer[]> {
    if (ids.length === 0) return [];
    const rows = await db
      .select()
      .from(transfers)
      .where(
        inArray(
          transfers.id,
          ids.map((id) => id.toString()),
        ),
      );
    return rows.map((row) => Transfer.reconstitute(row));
  }

  async findByFamilyIdForUpdate(familyId: FamilyId, tx?: TransactionClient): Promise<Transfer[]> {
    const id = familyId.toString();
    // el mismo orden siempre: así dos familias que se eliminan a la vez no se bloquean entre sí
    const rows = await (tx ?? db)
      .select()
      .from(transfers)
      .where(or(eq(transfers.sourceFamilyId, id), eq(transfers.destinationFamilyId, id)))
      .orderBy(asc(transfers.id))
      .for("update");
    return rows.map((row) => Transfer.reconstitute(row));
  }

  async findLatest(criteria: LatestTransferCriteria): Promise<Transfer | null> {
    const sourceFamilyId = criteria.sourceFamilyId.toString();
    const [row] = await db
      .select({ transfer: transfers })
      .from(transfers)
      .innerJoin(
        financialItems,
        and(
          eq(financialItems.transferId, transfers.id),
          // las dos partes tienen la misma fecha: basta con la del origen
          eq(financialItems.familyId, sourceFamilyId),
        ),
      )
      .where(
        and(
          eq(transfers.sourceFamilyId, sourceFamilyId),
          eq(transfers.destinationFamilyId, criteria.destinationFamilyId.toString()),
          eq(transfers.createdBy, criteria.createdBy.toString()),
          isNull(transfers.separatedAt),
        ),
      )
      .orderBy(desc(financialItems.occurredOn), desc(transfers.createdAt))
      .limit(1);
    return row ? Transfer.reconstitute(row.transfer) : null;
  }
}

export { DrizzleTransferRepository };
