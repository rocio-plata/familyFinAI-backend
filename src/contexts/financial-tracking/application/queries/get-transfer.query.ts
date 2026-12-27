// src/contexts/financial-tracking/application/queries/get-transfer.query.ts
import type { GetFamilySummariesQuery } from "../../../family-access/application/queries/get-family-summaries.query.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { UserId } from "../../../family-access/domain/value-objects/user-id.js";
import { TransferNotFoundError } from "../../domain/errors/transfer-not-found.error.js";
import { TransferNotManageableError } from "../../domain/errors/transfer-not-manageable.error.js";
import type { FinancialItemRepository } from "../../domain/repositories/financial-item.repository.js";
import type { TransferRepository } from "../../domain/repositories/transfer.repository.js";
import type { TransferId } from "../../domain/value-objects/transfer-id.js";
import type { TransferParts } from "../commands/create-transfer.usecase.js";
import { resolveTransferAccess } from "../transfer-access.js";

type GetTransferInput = {
  familyId: FamilyId;
  transferId: TransferId;
  requestedBy: UserId;
};

/** Las dos partes de una transferencia, solo para quien pertenece a las dos familias. */
class GetTransferQuery {
  constructor(
    private readonly transferRepository: TransferRepository,
    private readonly itemRepository: FinancialItemRepository,
    private readonly getFamilySummariesQuery: GetFamilySummariesQuery,
  ) {}

  async execute(input: GetTransferInput): Promise<TransferParts> {
    const transfer = await this.transferRepository.findById(input.transferId);
    if (!transfer?.involves(input.familyId)) {
      throw new TransferNotFoundError(input.transferId.toString());
    }

    const families = await this.getFamilySummariesQuery.execute({
      familyIds: [transfer.sourceFamilyId, transfer.destinationFamilyId],
    });
    const access = resolveTransferAccess(transfer, families, input.requestedBy);
    // una vez separadas, cada parte se consulta y se cambia como un movimiento normal
    if (!access.linked || !access.viewerInBothFamilies) throw new TransferNotManageableError();

    const items = await this.itemRepository.findByTransferId(transfer.id);
    const own = items.find((item) => item.familyId.equals(input.familyId));
    const counterpart = items.find((item) => !item.familyId.equals(input.familyId));
    if (!own || !counterpart) throw new TransferNotFoundError(input.transferId.toString());
    return { transfer, own, counterpart };
  }
}

export { GetTransferQuery };
