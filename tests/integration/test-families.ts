// tests/integration/test-families.ts
import { inArray } from "drizzle-orm";
import { Family } from "../../src/contexts/family-access/domain/entities/family.js";
import type { FamilyId } from "../../src/contexts/family-access/domain/value-objects/family-id.js";
import { FamilyName } from "../../src/contexts/family-access/domain/value-objects/family-name.js";
import { UserId } from "../../src/contexts/family-access/domain/value-objects/user-id.js";
import { DrizzleFamilyRepository } from "../../src/contexts/family-access/infrastructure/persistence/drizzle-family.repository.js";
import { families } from "../../src/contexts/family-access/infrastructure/persistence/schema.js";
import { db } from "../../src/platform/db/connection.js";

const createdFamilyIds: string[] = [];

/** Los datos de una familia solo se pueden guardar si la familia existe. */
async function createTestFamily(): Promise<FamilyId> {
  const family = Family.create(FamilyName.of("Familia de prueba"), UserId.generate());
  await new DrizzleFamilyRepository().add(family);
  createdFamilyIds.push(family.id.toString());
  return family.id;
}

/** Después de borrar los datos de cada una: las claves foráneas no los arrastran. */
async function deleteTestFamilies(): Promise<void> {
  const ids = createdFamilyIds.splice(0);
  if (ids.length > 0) await db.delete(families).where(inArray(families.id, ids));
}

export { createTestFamily, deleteTestFamilies };
