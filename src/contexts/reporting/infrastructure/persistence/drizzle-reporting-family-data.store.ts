// src/contexts/reporting/infrastructure/persistence/drizzle-reporting-family-data.store.ts
import { eq } from "drizzle-orm";
import { db } from "../../../../platform/db/connection.js";
import type { TransactionClient } from "../../../../platform/db/unit-of-work.js";
import type {
  DeletedFamily,
  FamilyDataStore,
} from "../../../family-access/domain/ports/family-data-store.port.js";
import { categoryPeriodAggregates, paymentMethodPeriodAggregates } from "./schema.js";

class DrizzleReportingFamilyDataStore implements FamilyDataStore {
  async count() {
    return {};
  }

  async erase(family: DeletedFamily, tx?: TransactionClient): Promise<void> {
    const client = tx ?? db;
    const id = family.id.toString();
    await client.delete(categoryPeriodAggregates).where(eq(categoryPeriodAggregates.familyId, id));
    await client
      .delete(paymentMethodPeriodAggregates)
      .where(eq(paymentMethodPeriodAggregates.familyId, id));
  }
}

export { DrizzleReportingFamilyDataStore };
