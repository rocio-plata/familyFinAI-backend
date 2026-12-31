// src/platform/db/family-data-stores.ts
import { DrizzleAiFamilyDataStore } from "../../contexts/ai-assistance/infrastructure/persistence/drizzle-ai-family-data.store.js";
import { DrizzleBudgetFamilyDataStore } from "../../contexts/budgeting/infrastructure/persistence/drizzle-budget-family-data.store.js";
import type { FamilyDataStore } from "../../contexts/family-access/domain/ports/family-data-store.port.js";
import { DrizzleFinancialFamilyDataStore } from "../../contexts/financial-tracking/infrastructure/persistence/drizzle-financial-family-data.store.js";
import { DrizzleReportingFamilyDataStore } from "../../contexts/reporting/infrastructure/persistence/drizzle-reporting-family-data.store.js";

/**
 * Todo lo que hay en PostgreSQL de una familia, además de sus transferencias. Una tabla nueva con
 * `family_id` debe borrarse aquí: su clave foránea impide eliminar la familia si se olvida.
 */
function buildDrizzleFamilyDataStores(): FamilyDataStore[] {
  return [
    new DrizzleFinancialFamilyDataStore(),
    new DrizzleBudgetFamilyDataStore(),
    new DrizzleReportingFamilyDataStore(),
    new DrizzleAiFamilyDataStore(),
  ];
}

export { buildDrizzleFamilyDataStores };
