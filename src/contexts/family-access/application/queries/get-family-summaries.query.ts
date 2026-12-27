// src/contexts/family-access/application/queries/get-family-summaries.query.ts
import type { Currency } from "../../../../shared-kernel/domain/currency.js";
import type { FamilyRepository } from "../../domain/repositories/family.repository.js";
import type { FamilyId } from "../../domain/value-objects/family-id.js";

type GetFamilySummariesInput = {
  familyIds: FamilyId[];
};

type FamilySummary = {
  familyId: FamilyId;
  name: string;
  defaultCurrency: Currency;
  memberIds: ReadonlySet<string>;
};

/** Datos de varias familias a la vez, por id. Las que no existen no aparecen en el resultado. */
class GetFamilySummariesQuery {
  constructor(private readonly familyRepository: FamilyRepository) {}

  async execute(input: GetFamilySummariesInput): Promise<Map<string, FamilySummary>> {
    const families = await this.familyRepository.findByIds(input.familyIds);
    return new Map(
      families.map((family) => [
        family.id.toString(),
        {
          familyId: family.id,
          name: family.name.toString(),
          defaultCurrency: family.defaultCurrency,
          memberIds: new Set(family.members.map((member) => member.userId.toString())),
        },
      ]),
    );
  }
}

export type { FamilySummary };
export { GetFamilySummariesQuery };
