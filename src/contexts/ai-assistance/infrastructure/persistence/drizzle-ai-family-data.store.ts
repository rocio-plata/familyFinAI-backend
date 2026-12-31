// src/contexts/ai-assistance/infrastructure/persistence/drizzle-ai-family-data.store.ts
import { eq } from "drizzle-orm";
import { db } from "../../../../platform/db/connection.js";
import type { TransactionClient } from "../../../../platform/db/unit-of-work.js";
import type {
  DeletedFamily,
  FamilyDataStore,
} from "../../../family-access/domain/ports/family-data-store.port.js";
import { merchantCategoryHistory, suggestions } from "./schema.js";

class DrizzleAiFamilyDataStore implements FamilyDataStore {
  async count() {
    return {};
  }

  async erase(family: DeletedFamily, tx?: TransactionClient): Promise<void> {
    const client = tx ?? db;
    const id = family.id.toString();
    await client.delete(merchantCategoryHistory).where(eq(merchantCategoryHistory.familyId, id));
    await client.delete(suggestions).where(eq(suggestions.familyId, id));
  }
}

export { DrizzleAiFamilyDataStore };
