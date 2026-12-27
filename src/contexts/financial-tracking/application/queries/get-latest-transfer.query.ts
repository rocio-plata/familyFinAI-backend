// src/contexts/financial-tracking/application/queries/get-latest-transfer.query.ts
import type { GetFamilySummariesQuery } from "../../../family-access/application/queries/get-family-summaries.query.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { UserId } from "../../../family-access/domain/value-objects/user-id.js";
import type { FinancialItemRepository } from "../../domain/repositories/financial-item.repository.js";
import type { TransferRepository } from "../../domain/repositories/transfer.repository.js";
import { TransferDirection } from "../../domain/value-objects/transfer-direction.js";
import { loadTransferParts, requireBothFamilies, type TransferParts } from "../transfer-access.js";

type GetLatestTransferInput = {
  familyId: FamilyId;
  counterpartFamilyId: FamilyId;
  /** Sentido visto desde `familyId`. */
  direction: TransferDirection;
  requestedBy: UserId;
};

/** La última que registró quien consulta entre esas dos familias, sin contar las ya separadas. */
class GetLatestTransferQuery {
  constructor(
    private readonly transferRepository: TransferRepository,
    private readonly itemRepository: FinancialItemRepository,
    private readonly getFamilySummariesQuery: GetFamilySummariesQuery,
  ) {}

  async execute(input: GetLatestTransferInput): Promise<TransferParts | null> {
    await requireBothFamilies(this.getFamilySummariesQuery, input);

    const isOut = input.direction === TransferDirection.Out;
    const transfer = await this.transferRepository.findLatest({
      sourceFamilyId: isOut ? input.familyId : input.counterpartFamilyId,
      destinationFamilyId: isOut ? input.counterpartFamilyId : input.familyId,
      createdBy: input.requestedBy,
    });
    return transfer ? loadTransferParts(this.itemRepository, transfer, input.familyId) : null;
  }
}

export type { GetLatestTransferInput };
export { GetLatestTransferQuery };
