// src/contexts/family-access/application/queries/get-family-deletion-impact.query.ts
import { FamilyNotFoundError } from "../../domain/errors/family-not-found.error.js";
import type { FamilyContents, FamilyDataStore } from "../../domain/ports/family-data-store.port.js";
import type { FamilyRepository } from "../../domain/repositories/family.repository.js";
import type { FamilyId } from "../../domain/value-objects/family-id.js";

type FamilyDeletionImpact = FamilyContents & {
  /** Incluye a quien consulta. */
  members: number;
};

class GetFamilyDeletionImpactQuery {
  constructor(
    private readonly familyRepository: FamilyRepository,
    private readonly dataStores: readonly FamilyDataStore[],
  ) {}

  async execute(input: { familyId: FamilyId }): Promise<FamilyDeletionImpact> {
    const family = await this.familyRepository.findById(input.familyId);
    if (!family) throw new FamilyNotFoundError(input.familyId);

    const counts = await Promise.all(this.dataStores.map((store) => store.count(input.familyId)));
    const empty = { items: 0, budgets: 0, categories: 0, paymentMethods: 0, transfers: 0 };
    return Object.assign(empty, ...counts, { members: family.members.length });
  }
}

export type { FamilyDeletionImpact };
export { GetFamilyDeletionImpactQuery };
