// src/contexts/financial-tracking/infrastructure/http/transfer.dto.ts
import type { UserId } from "../../../family-access/domain/value-objects/user-id.js";
import { toFinancialItemDTO } from "../../application/queries/get-financial-items.query.js";
import type { GetTransferLinksQuery } from "../../application/queries/get-transfer-links.query.js";
import type { TransferParts } from "../../application/transfer-access.js";
import { serializeFinancialItem } from "./financial-item.dto.js";

async function serializeTransfer(
  getTransferLinksQuery: GetTransferLinksQuery,
  { transfer, own, counterpart }: TransferParts,
  viewerId: UserId,
) {
  const links = await getTransferLinksQuery.execute({ items: [own, counterpart], viewerId });
  return {
    id: transfer.id.toString(),
    own: serializeFinancialItem(toFinancialItemDTO(own), links.get(own.id.toString())),
    counterpart: serializeFinancialItem(
      toFinancialItemDTO(counterpart),
      links.get(counterpart.id.toString()),
    ),
  };
}

export { serializeTransfer };
