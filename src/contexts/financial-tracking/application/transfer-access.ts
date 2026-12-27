// src/contexts/financial-tracking/application/transfer-access.ts
import type { TransactionClient } from "../../../platform/db/unit-of-work.js";
import type {
  FamilySummary,
  GetFamilySummariesQuery,
} from "../../family-access/application/queries/get-family-summaries.query.js";
import { NotAFamilyMemberError } from "../../family-access/domain/errors/not-a-family-member.error.js";
import type { FamilyId } from "../../family-access/domain/value-objects/family-id.js";
import type { UserId } from "../../family-access/domain/value-objects/user-id.js";
import type { FinancialItem } from "../domain/entities/financial-item.js";
import type { Transfer } from "../domain/entities/transfer.js";
import { CounterpartFamilyNotAccessibleError } from "../domain/errors/counterpart-family-not-accessible.error.js";
import { TransferNotFoundError } from "../domain/errors/transfer-not-found.error.js";
import { TransferNotManageableError } from "../domain/errors/transfer-not-manageable.error.js";
import type { FinancialItemRepository } from "../domain/repositories/financial-item.repository.js";
import type { TransferRepository } from "../domain/repositories/transfer.repository.js";
import type { TransferId } from "../domain/value-objects/transfer-id.js";

type TransferParts = {
  transfer: Transfer;
  own: FinancialItem;
  counterpart: FinancialItem;
};

type TransferAccess = {
  linked: boolean;
  viewerInBothFamilies: boolean;
  /** Puede cambiarla: está en las dos familias, o cada parte ya es independiente. */
  canManage: boolean;
};

function membersOf(familyId: FamilyId, families: ReadonlyMap<string, FamilySummary>) {
  return families.get(familyId.toString())?.memberIds ?? new Set<string>();
}

/** Las dos partes siguen unidas: no se han separado y alguien pertenece a las dos familias. */
function isLinked(transfer: Transfer, families: ReadonlyMap<string, FamilySummary>): boolean {
  if (transfer.separatedAt !== null) return false;
  const destination = membersOf(transfer.destinationFamilyId, families);
  return [...membersOf(transfer.sourceFamilyId, families)].some((id) => destination.has(id));
}

function resolveTransferAccess(
  transfer: Transfer,
  families: ReadonlyMap<string, FamilySummary>,
  viewerId: UserId,
): TransferAccess {
  const viewer = viewerId.toString();
  const linked = isLinked(transfer, families);
  const viewerInBothFamilies =
    membersOf(transfer.sourceFamilyId, families).has(viewer) &&
    membersOf(transfer.destinationFamilyId, families).has(viewer);
  return { linked, viewerInBothFamilies, canManage: viewerInBothFamilies || !linked };
}

type BothFamiliesInput = {
  familyId: FamilyId;
  counterpartFamilyId: FamilyId;
  requestedBy: UserId;
};

/** Las dos familias, solo si quien lo pide pertenece a ambas. */
async function requireBothFamilies(
  getFamilySummariesQuery: GetFamilySummariesQuery,
  input: BothFamiliesInput,
): Promise<{ ownFamily: FamilySummary; counterpartFamily: FamilySummary }> {
  const families = await getFamilySummariesQuery.execute({
    familyIds: [input.familyId, input.counterpartFamilyId],
  });
  const userId = input.requestedBy.toString();
  const ownFamily = families.get(input.familyId.toString());
  if (!ownFamily?.memberIds.has(userId)) throw new NotAFamilyMemberError();
  const counterpartFamily = families.get(input.counterpartFamilyId.toString());
  if (!counterpartFamily?.memberIds.has(userId)) throw new CounterpartFamilyNotAccessibleError();
  return { ownFamily, counterpartFamily };
}

type ManageableTransferInput = {
  familyId: FamilyId;
  transferId: TransferId;
  requestedBy: UserId;
};

type ManageableTransfer = {
  transfer: Transfer;
  ownFamily: FamilySummary;
  counterpartFamily: FamilySummary;
};

/** Transferencia de la familia, solo si sigue unida y quien la pide pertenece a las dos. */
async function requireManageableTransfer(
  transferRepository: TransferRepository,
  getFamilySummariesQuery: GetFamilySummariesQuery,
  input: ManageableTransferInput,
): Promise<ManageableTransfer> {
  const transfer = await transferRepository.findById(input.transferId);
  if (!transfer?.involves(input.familyId)) {
    throw new TransferNotFoundError(input.transferId.toString());
  }

  const families = await getFamilySummariesQuery.execute({
    familyIds: [transfer.sourceFamilyId, transfer.destinationFamilyId],
  });
  const access = resolveTransferAccess(transfer, families, input.requestedBy);
  const ownFamily = families.get(input.familyId.toString());
  const counterpartFamily = families.get(transfer.counterpartOf(input.familyId).toString());
  // una vez separadas, cada parte se consulta y se cambia como un movimiento normal
  if (!access.linked || !access.viewerInBothFamilies || !ownFamily || !counterpartFamily) {
    throw new TransferNotManageableError();
  }
  return { transfer, ownFamily, counterpartFamily };
}

/**
 * Bloquea la transferencia hasta el final de la transacción y comprueba que nadie la eliminó ni
 * la separó desde que se consultó.
 */
async function lockLinkedTransfer(
  transferRepository: TransferRepository,
  transferId: TransferId,
  tx?: TransactionClient,
): Promise<Transfer> {
  const transfer = await transferRepository.findByIdForUpdate(transferId, tx);
  if (!transfer) throw new TransferNotFoundError(transferId.toString());
  if (transfer.separatedAt !== null) throw new TransferNotManageableError();
  return transfer;
}

async function loadTransferParts(
  itemRepository: FinancialItemRepository,
  transfer: Transfer,
  familyId: FamilyId,
  tx?: TransactionClient,
): Promise<TransferParts> {
  const items = await itemRepository.findByTransferId(transfer.id, tx);
  const own = items.find((item) => item.familyId.equals(familyId));
  const counterpart = items.find((item) => !item.familyId.equals(familyId));
  if (!own || !counterpart) throw new TransferNotFoundError(transfer.id.toString());
  return { transfer, own, counterpart };
}

export type { ManageableTransferInput, TransferAccess, TransferParts };
export {
  isLinked,
  loadTransferParts,
  lockLinkedTransfer,
  requireBothFamilies,
  requireManageableTransfer,
  resolveTransferAccess,
};
