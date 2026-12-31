// src/contexts/budgeting/infrastructure/persistence/drizzle-budget-family-data.store.ts
import { eq } from "drizzle-orm";
import { db } from "../../../../platform/db/connection.js";
import type { TransactionClient } from "../../../../platform/db/unit-of-work.js";
import type {
  DeletedFamily,
  FamilyContents,
  FamilyDataStore,
} from "../../../family-access/domain/ports/family-data-store.port.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import { budgetConfigurations, budgetPeriodStatuses, budgets } from "./schema.js";

class DrizzleBudgetFamilyDataStore implements FamilyDataStore {
  async count(familyId: FamilyId): Promise<Partial<FamilyContents>> {
    return { budgets: await db.$count(budgets, eq(budgets.familyId, familyId.toString())) };
  }

  async erase(family: DeletedFamily, tx?: TransactionClient): Promise<void> {
    const client = tx ?? db;
    const id = family.id.toString();
    await client.delete(budgetConfigurations).where(eq(budgetConfigurations.familyId, id));
    await client.delete(budgetPeriodStatuses).where(eq(budgetPeriodStatuses.familyId, id));
    await client.delete(budgets).where(eq(budgets.familyId, id));
  }
}

export { DrizzleBudgetFamilyDataStore };
