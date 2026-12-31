// src/contexts/family-access/application/commands/delete-family.usecase.ts
import type { UnitOfWork } from "../../../../platform/db/unit-of-work.js";
import { FamilyNotFoundError } from "../../domain/errors/family-not-found.error.js";
import type { FamilyDataStore } from "../../domain/ports/family-data-store.port.js";
import type { FamilyRepository } from "../../domain/repositories/family.repository.js";
import type { FamilyId } from "../../domain/value-objects/family-id.js";
import type { UserId } from "../../domain/value-objects/user-id.js";

type DeleteFamilyCommand = {
  familyId: FamilyId;
  /** Lo que escribió la persona para confirmar. */
  confirmationName: string;
  deletedBy: UserId;
};

/** Elimina la familia con todo lo suyo, o nada. No se puede deshacer. */
class DeleteFamilyUseCase {
  constructor(
    private readonly familyRepository: FamilyRepository,
    private readonly dataStores: readonly FamilyDataStore[],
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: DeleteFamilyCommand): Promise<void> {
    await this.unitOfWork.run(async (tx) => {
      // bloqueada: nadie cambia sus roles ni le añade datos hasta que termine
      const family = await this.familyRepository.findByIdForUpdate(command.familyId, tx);
      if (!family) throw new FamilyNotFoundError(command.familyId);
      family.assertCanBeDeleted(command.confirmationName, command.deletedBy);

      const deleted = { id: family.id, name: family.name.toString() };
      for (const store of this.dataStores) await store.erase(deleted, tx);
      await this.familyRepository.delete(family.id, tx);
    });
  }
}

export type { DeleteFamilyCommand };
export { DeleteFamilyUseCase };
