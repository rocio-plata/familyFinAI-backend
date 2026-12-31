// tests/unit/contexts/family-access/domain/doubles/in-memory-family.repository.ts

import type { Family } from "../../../../../src/contexts/family-access/domain/entities/family.js";
import { FamilyNotFoundError } from "../../../../../src/contexts/family-access/domain/errors/family-not-found.error.js";
import type { FamilyRepository } from "../../../../../src/contexts/family-access/domain/repositories/family.repository.js";
import type { FamilyId } from "../../../../../src/contexts/family-access/domain/value-objects/family-id.js";
import type { UserId } from "../../../../../src/contexts/family-access/domain/value-objects/user-id.js";

class InMemoryFamilyRepository implements FamilyRepository {
  private readonly families = new Map<string, Family>();

  async add(family: Family): Promise<void> {
    this.families.set(family.id.toString(), family);
  }

  async save(family: Family): Promise<void> {
    if (!this.families.has(family.id.toString())) throw new FamilyNotFoundError(family.id);
    this.families.set(family.id.toString(), family);
  }

  async delete(id: FamilyId): Promise<void> {
    this.families.delete(id.toString());
  }

  async findByIdForUpdate(id: FamilyId): Promise<Family | null> {
    return this.findById(id);
  }

  async findById(id: FamilyId): Promise<Family | null> {
    return this.families.get(id.toString()) ?? null;
  }

  async findByIds(ids: FamilyId[]): Promise<Family[]> {
    const wanted = new Set(ids.map((id) => id.toString()));
    return [...this.families.values()].filter((family) => wanted.has(family.id.toString()));
  }

  async findAllByMemberUserId(userId: UserId): Promise<Family[]> {
    return [...this.families.values()].filter((family) => family.findMembership(userId) !== null);
  }
}

export { InMemoryFamilyRepository };
