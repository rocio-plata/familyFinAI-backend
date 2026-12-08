// src/contexts/financial-tracking/application/queries/get-financial-item.query.ts
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { FinancialItem } from "../../domain/entities/financial-item.js";
import type { FinancialItemRepository } from "../../domain/repositories/financial-item.repository.js";
import type { FinancialItemId } from "../../domain/value-objects/financial-item-id.js";

type GetFinancialItemInput = {
  familyId: FamilyId;
  itemId: FinancialItemId;
};

/** Devuelve un movimiento de la familia, o null si no existe o pertenece a otra familia. */
class GetFinancialItemQuery {
  constructor(private readonly financialItemRepository: FinancialItemRepository) {}

  async execute(input: GetFinancialItemInput): Promise<FinancialItem | null> {
    const item = await this.financialItemRepository.findById(input.itemId);
    if (!item?.familyId.equals(input.familyId)) return null;
    return item;
  }
}

export type { GetFinancialItemInput };
export { GetFinancialItemQuery };
