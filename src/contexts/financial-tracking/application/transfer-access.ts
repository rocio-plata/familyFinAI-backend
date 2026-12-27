// src/contexts/financial-tracking/application/transfer-access.ts
import type { FamilySummary } from "../../family-access/application/queries/get-family-summaries.query.js";
import type { UserId } from "../../family-access/domain/value-objects/user-id.js";
import type { Transfer } from "../domain/entities/transfer.js";

type TransferAccess = {
  /** Las dos partes siguen unidas: alguien pertenece a las dos familias y no se han separado. */
  linked: boolean;
  viewerInBothFamilies: boolean;
  /** Puede cambiarla: está en las dos familias, o cada parte ya es independiente. */
  canManage: boolean;
};

function resolveTransferAccess(
  transfer: Transfer,
  families: ReadonlyMap<string, FamilySummary>,
  viewerId: UserId,
): TransferAccess {
  const source = families.get(transfer.sourceFamilyId.toString())?.memberIds ?? new Set<string>();
  const destination =
    families.get(transfer.destinationFamilyId.toString())?.memberIds ?? new Set<string>();
  const viewer = viewerId.toString();

  const linked =
    transfer.separatedAt === null && [...source].some((memberId) => destination.has(memberId));
  const viewerInBothFamilies = source.has(viewer) && destination.has(viewer);
  return { linked, viewerInBothFamilies, canManage: viewerInBothFamilies || !linked };
}

export type { TransferAccess };
export { resolveTransferAccess };
