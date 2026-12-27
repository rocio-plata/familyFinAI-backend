// tests/unit/contexts/financial-tracking/helpers/build-transfer-part-writer.ts
import { GetFamilySummariesQuery } from "../../../../../src/contexts/family-access/application/queries/get-family-summaries.query.js";
import { TransferPartWriter } from "../../../../../src/contexts/financial-tracking/application/transfer-part-writer.js";
import { InMemoryTransferRepository } from "../../../../../src/contexts/financial-tracking/infrastructure/persistence/in-memory-transfer.repository.js";
import { DirectUnitOfWork } from "../../../../../src/platform/db/unit-of-work.js";
import { InMemoryFamilyRepository } from "../../family-access/doubles/in-memory-family.repository.js";
import { InMemoryFinancialItemRepository } from "../doubles/in-memory-financial-item.repository.js";

/** Para tests de movimientos que no son parte de ninguna transferencia. */
function buildTransferPartWriter(): TransferPartWriter {
  return new TransferPartWriter(
    new InMemoryTransferRepository(new InMemoryFinancialItemRepository()),
    new GetFamilySummariesQuery(new InMemoryFamilyRepository()),
    new DirectUnitOfWork(),
  );
}

export { buildTransferPartWriter };
