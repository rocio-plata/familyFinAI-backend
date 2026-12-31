// src/contexts/family-access/application/commands/rename-family.usecase.ts
import type { UnitOfWork } from "../../../../platform/db/unit-of-work.js";
import { FamilyNotFoundError } from "../../domain/errors/family-not-found.error.js";
import type { FamilyRepository } from "../../domain/repositories/family.repository.js";
import type { FamilyId } from "../../domain/value-objects/family-id.js";
import { FamilyName } from "../../domain/value-objects/family-name.js";
import type { UserId } from "../../domain/value-objects/user-id.js";

type RenameFamilyCommand = {
  familyId: FamilyId;
  name: string;
  renamedBy: UserId;
};

class RenameFamilyUseCase {
  constructor(
    private readonly familyRepository: FamilyRepository,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: RenameFamilyCommand): Promise<void> {
    const name = FamilyName.of(command.name);
    await this.unitOfWork.run(async (tx) => {
      const family = await this.familyRepository.findByIdForUpdate(command.familyId, tx);
      if (!family) throw new FamilyNotFoundError(command.familyId);

      family.rename(name, command.renamedBy);
      await this.familyRepository.save(family, tx);
    });
  }
}

export type { RenameFamilyCommand };
export { RenameFamilyUseCase };
