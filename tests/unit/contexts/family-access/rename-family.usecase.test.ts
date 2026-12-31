// tests/unit/contexts/family-access/rename-family.usecase.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { RenameFamilyUseCase } from "../../../../src/contexts/family-access/application/commands/rename-family.usecase.js";
import { Family } from "../../../../src/contexts/family-access/domain/entities/family.js";
import { FamilyNotFoundError } from "../../../../src/contexts/family-access/domain/errors/family-not-found.error.js";
import { InsufficientRoleError } from "../../../../src/contexts/family-access/domain/errors/insufficient-role.error.js";
import { InvalidFamilyNameError } from "../../../../src/contexts/family-access/domain/errors/invalid-family-name.error.js";
import { FamilyId } from "../../../../src/contexts/family-access/domain/value-objects/family-id.js";
import { FamilyName } from "../../../../src/contexts/family-access/domain/value-objects/family-name.js";
import { Role } from "../../../../src/contexts/family-access/domain/value-objects/role.js";
import { UserId } from "../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { DirectUnitOfWork } from "../../../../src/platform/db/unit-of-work.js";
import { InMemoryFamilyRepository } from "./doubles/in-memory-family.repository.js";

describe("RenameFamilyUseCase", () => {
  const ownerId = UserId.generate();
  const memberId = UserId.generate();
  let familyRepository: InMemoryFamilyRepository;
  let useCase: RenameFamilyUseCase;
  let family: Family;

  beforeEach(async () => {
    familyRepository = new InMemoryFamilyRepository();
    useCase = new RenameFamilyUseCase(familyRepository, new DirectUnitOfWork());
    family = Family.create(FamilyName.of("Casa"), ownerId);
    family.addMemberFromInvitationData(memberId, Role.member());
    await familyRepository.add(family);
  });

  const currentName = async () => (await familyRepository.findById(family.id))?.name.toString();

  test("el Propietario cambia el nombre, sin los espacios del borde", async () => {
    await useCase.execute({ familyId: family.id, name: "  Casa nueva ", renamedBy: ownerId });
    assert.equal(await currentName(), "Casa nueva");
  });

  test("rechaza a un Integrante y a quien no pertenece", async () => {
    for (const renamedBy of [memberId, UserId.generate()]) {
      await assert.rejects(
        useCase.execute({ familyId: family.id, name: "Otra", renamedBy }),
        InsufficientRoleError,
      );
    }
    assert.equal(await currentName(), "Casa");
  });

  test("rechaza un nombre vacío o de más de 60 caracteres", async () => {
    for (const name of ["   ", "x".repeat(61)]) {
      await assert.rejects(
        useCase.execute({ familyId: family.id, name, renamedBy: ownerId }),
        InvalidFamilyNameError,
      );
    }
    assert.equal(await currentName(), "Casa");
  });

  test("falla si la familia no existe", async () => {
    await assert.rejects(
      useCase.execute({ familyId: FamilyId.generate(), name: "Otra", renamedBy: ownerId }),
      FamilyNotFoundError,
    );
  });
});
