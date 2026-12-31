// src/contexts/financial-tracking/application/queries/get-transfer-links.query.ts
import type { GetFamilySummariesQuery } from "../../../family-access/application/queries/get-family-summaries.query.js";
import { FamilyNotFoundError } from "../../../family-access/domain/errors/family-not-found.error.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { UserId } from "../../../family-access/domain/value-objects/user-id.js";
import { TransferNotFoundError } from "../../domain/errors/transfer-not-found.error.js";
import type { TransferRepository } from "../../domain/repositories/transfer.repository.js";
import type { FinancialItemId } from "../../domain/value-objects/financial-item-id.js";
import type { TransferDirection } from "../../domain/value-objects/transfer-direction.js";
import type { TransferId } from "../../domain/value-objects/transfer-id.js";
import { resolveTransferAccess } from "../transfer-access.js";

type TransferableItem = {
  id: FinancialItemId;
  familyId: FamilyId;
  transferId: TransferId | null;
};

type GetTransferLinksInput = {
  items: TransferableItem[];
  viewerId: UserId;
};

type TransferLinkDTO = {
  transferId: TransferId;
  /** Sentido visto desde la familia del movimiento. */
  direction: TransferDirection;
  counterpartFamilyName: string;
  /** La otra familia ya no existe: el nombre es el que tenía al eliminarse. */
  counterpartFamilyDeleted: boolean;
  /** Solo para quien pertenece a las dos familias; si no, nulo. */
  counterpartFamilyId: FamilyId | null;
  linked: boolean;
  canManage: boolean;
};

/**
 * Transferencia de cada movimiento que es parte de una, por id de movimiento. Consulta las
 * transferencias y las familias una sola vez, sin importar cuántos movimientos reciba.
 */
class GetTransferLinksQuery {
  constructor(
    private readonly transferRepository: TransferRepository,
    private readonly getFamilySummariesQuery: GetFamilySummariesQuery,
  ) {}

  async execute(input: GetTransferLinksInput): Promise<Map<string, TransferLinkDTO>> {
    const links = new Map<string, TransferLinkDTO>();
    const transferIds = uniqueById(
      input.items.flatMap((item) => (item.transferId ? [item.transferId] : [])),
    );
    if (transferIds.length === 0) return links;

    const transfers = new Map(
      (await this.transferRepository.findByIds(transferIds)).map((transfer) => [
        transfer.id.toString(),
        transfer,
      ]),
    );
    const families = await this.getFamilySummariesQuery.execute({
      familyIds: uniqueById(
        [...transfers.values()].flatMap((transfer) => [
          transfer.sourceFamilyId,
          transfer.destinationFamilyId,
        ]),
      ),
    });

    for (const item of input.items) {
      if (!item.transferId) continue;
      const transfer = transfers.get(item.transferId.toString());
      if (!transfer) throw new TransferNotFoundError(item.transferId.toString());
      const counterpartId = transfer.counterpartOf(item.familyId);
      const counterpart = families.get(counterpartId.toString());
      const counterpartName = counterpart?.name ?? transfer.deletedFamilyName;
      if (counterpartName === null) throw new FamilyNotFoundError(counterpartId);

      const access = resolveTransferAccess(transfer, families, input.viewerId);
      links.set(item.id.toString(), {
        transferId: transfer.id,
        direction: transfer.directionFor(item.familyId),
        counterpartFamilyName: counterpartName,
        counterpartFamilyDeleted: counterpart === undefined,
        counterpartFamilyId: access.viewerInBothFamilies ? counterpartId : null,
        linked: access.linked,
        canManage: access.canManage,
      });
    }
    return links;
  }
}

function uniqueById<T extends { toString(): string }>(ids: T[]): T[] {
  return [...new Map(ids.map((id) => [id.toString(), id])).values()];
}

export type { TransferLinkDTO };
export { GetTransferLinksQuery };
