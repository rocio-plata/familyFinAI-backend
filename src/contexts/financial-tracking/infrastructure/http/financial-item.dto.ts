// src/contexts/financial-tracking/infrastructure/http/financial-item.dto.ts
import { toMoneyDto } from "../../../../platform/http/money.dto.js";
import type { FinancialItemDTO } from "../../application/queries/get-financial-items.query.js";
import type { TransferLinkDTO } from "../../application/queries/get-transfer-links.query.js";

function serializeFinancialItem(item: FinancialItemDTO, link: TransferLinkDTO | undefined) {
  return {
    id: item.id.toString(),
    familyId: item.familyId.toString(),
    recordedBy: item.recordedBy.toString(),
    paymentMethodId: item.paymentMethodId?.toString() ?? null,
    type: item.type,
    amount: toMoneyDto(item.amount),
    categoryId: item.categoryId.toString(),
    tagId: item.tagId?.toString() ?? null,
    title: item.title.toString(),
    note: item.note?.toString() ?? null,
    occurredOn: item.occurredOn.toISOString(),
    createdAt: item.createdAt.toISOString(),
    transfer: link ? serializeTransferLink(link) : null,
  };
}

function serializeTransferLink(link: TransferLinkDTO) {
  return {
    id: link.transferId.toString(),
    direction: link.direction,
    counterpartFamilyName: link.counterpartFamilyName,
    counterpartFamilyDeleted: link.counterpartFamilyDeleted,
    counterpartFamilyId: link.counterpartFamilyId?.toString() ?? null,
    linked: link.linked,
    canManage: link.canManage,
  };
}

export { serializeFinancialItem };
