// /src/contexts/financial-tracking/domain/repositories/financial-item.repository.ts

import type { TransactionClient } from "../../../../platform/db/unit-of-work.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { FinancialItem } from "../entities/financial-item.js";
import type { CategoryId } from "../value-objects/category-id.js";
import type { FinancialItemId } from "../value-objects/financial-item-id.js";
import type { FinancialItemType } from "../value-objects/financial-item-type.js";
import type { PaymentMethodId } from "../value-objects/payment-method-id.js";
import type { TagId } from "../value-objects/tag-id.js";
import type { TransferId } from "../value-objects/transfer-id.js";

interface FinancialItemFilters {
  period?: { from: Date; to: Date };
  from?: Date;
  to?: Date;
  categoryId?: CategoryId;
  tagId?: TagId;
  type?: FinancialItemType;
}

interface FinancialItemRepository {
  save(item: FinancialItem, tx?: TransactionClient): Promise<void>;
  findById(id: FinancialItemId): Promise<FinancialItem | null>;
  findByFamilyId(familyId: FamilyId, filters?: FinancialItemFilters): Promise<FinancialItem[]>;
  findByTransferId(transferId: TransferId, tx?: TransactionClient): Promise<FinancialItem[]>;
  existsByFamilyId(familyId: FamilyId): Promise<boolean>;
  delete(id: FinancialItemId, tx?: TransactionClient): Promise<void>;
  countByCategory(categoryId: CategoryId): Promise<number>;
  countByTag(tagId: TagId): Promise<number>;
  countByPaymentMethod(paymentMethodId: PaymentMethodId): Promise<number>;
}

export type { FinancialItemFilters, FinancialItemRepository };
