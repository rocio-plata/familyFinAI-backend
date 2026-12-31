// tests/unit/contexts/family-access/doubles/fake-family-data-store.ts
import type {
  DeletedFamily,
  FamilyContents,
  FamilyDataStore,
} from "../../../../../src/contexts/family-access/domain/ports/family-data-store.port.js";

class FakeFamilyDataStore implements FamilyDataStore {
  readonly erased: DeletedFamily[] = [];

  constructor(private readonly contents: Partial<FamilyContents> = {}) {}

  async count(): Promise<Partial<FamilyContents>> {
    return this.contents;
  }

  async erase(family: DeletedFamily): Promise<void> {
    this.erased.push(family);
  }
}

export { FakeFamilyDataStore };
