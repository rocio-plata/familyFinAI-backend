// src/contexts/financial-tracking/infrastructure/persistence/drizzle-financial-family-data.store.ts
import { and, eq, exists, ne, or } from "drizzle-orm";
import { db } from "../../../../platform/db/connection.js";
import type { TransactionClient } from "../../../../platform/db/unit-of-work.js";
import type {
  DeletedFamily,
  FamilyContents,
  FamilyDataStore,
} from "../../../family-access/domain/ports/family-data-store.port.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import {
  categories,
  financialItems,
  paymentMethods,
  transfers,
  userPaymentMethodPreferences,
} from "./schema.js";

class DrizzleFinancialFamilyDataStore implements FamilyDataStore {
  async count(familyId: FamilyId): Promise<Partial<FamilyContents>> {
    const id = familyId.toString();
    const partInOtherFamily = db
      .select({ id: financialItems.id })
      .from(financialItems)
      .where(and(eq(financialItems.transferId, transfers.id), ne(financialItems.familyId, id)));
    const [items, categoryCount, paymentMethodCount, transferCount] = await Promise.all([
      db.$count(financialItems, eq(financialItems.familyId, id)),
      db.$count(categories, eq(categories.familyId, id)),
      db.$count(paymentMethods, eq(paymentMethods.familyId, id)),
      db.$count(
        transfers,
        and(
          or(eq(transfers.sourceFamilyId, id), eq(transfers.destinationFamilyId, id)),
          exists(partInOtherFamily),
        ),
      ),
    ]);
    return {
      items,
      categories: categoryCount,
      paymentMethods: paymentMethodCount,
      transfers: transferCount,
    };
  }

  async erase(family: DeletedFamily, tx?: TransactionClient): Promise<void> {
    const client = tx ?? db;
    const id = family.id.toString();
    // en este orden por las claves foráneas; las etiquetas se borran con su categoría
    await client.delete(financialItems).where(eq(financialItems.familyId, id));
    await client
      .delete(userPaymentMethodPreferences)
      .where(eq(userPaymentMethodPreferences.familyId, id));
    await client.delete(paymentMethods).where(eq(paymentMethods.familyId, id));
    await client.delete(categories).where(eq(categories.familyId, id));
  }
}

export { DrizzleFinancialFamilyDataStore };
