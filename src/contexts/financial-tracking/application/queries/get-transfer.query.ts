// src/contexts/financial-tracking/application/queries/get-transfer.query.ts
import type { GetFamilySummariesQuery } from "../../../family-access/application/queries/get-family-summaries.query.js";
import type { FinancialItemRepository } from "../../domain/repositories/financial-item.repository.js";
import type { TransferRepository } from "../../domain/repositories/transfer.repository.js";
import {
  loadTransferParts,
  type ManageableTransferInput,
  requireManageableTransfer,
  type TransferParts,
} from "../transfer-access.js";

/** Las dos partes de una transferencia, solo para quien pertenece a las dos familias. */
class GetTransferQuery {
  constructor(
    private readonly transferRepository: TransferRepository,
    private readonly itemRepository: FinancialItemRepository,
    private readonly getFamilySummariesQuery: GetFamilySummariesQuery,
  ) {}

  async execute(input: ManageableTransferInput): Promise<TransferParts> {
    const { transfer } = await requireManageableTransfer(
      this.transferRepository,
      this.getFamilySummariesQuery,
      input,
    );
    return loadTransferParts(this.itemRepository, transfer, input.familyId);
  }
}

export { GetTransferQuery };
