// tests/unit/contexts/family-access/delete-family.usecase.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { DeleteFamilyUseCase } from "../../../../src/contexts/family-access/application/commands/delete-family.usecase.js";
import { Family } from "../../../../src/contexts/family-access/domain/entities/family.js";
import { DeletionNameMismatchError } from "../../../../src/contexts/family-access/domain/errors/deletion-name-mismatch.error.js";
import { FamilyNotFoundError } from "../../../../src/contexts/family-access/domain/errors/family-not-found.error.js";
import { InsufficientRoleError } from "../../../../src/contexts/family-access/domain/errors/insufficient-role.error.js";
import { FamilyId } from "../../../../src/contexts/family-access/domain/value-objects/family-id.js";
import { FamilyName } from "../../../../src/contexts/family-access/domain/value-objects/family-name.js";
import { Role } from "../../../../src/contexts/family-access/domain/value-objects/role.js";
import { UserId } from "../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { DirectUnitOfWork } from "../../../../src/platform/db/unit-of-work.js";
import { FakeFamilyDataStore } from "./doubles/fake-family-data-store.js";
import { InMemoryFamilyRepository } from "./doubles/in-memory-family.repository.js";

describe("DeleteFamilyUseCase", () => {
  const ownerId = UserId.generate();
  const memberId = UserId.generate();
  let familyRepository: InMemoryFamilyRepository;
  let stores: FakeFamilyDataStore[];
  let useCase: DeleteFamilyUseCase;
  let family: Family;

  beforeEach(async () => {
    familyRepository = new InMemoryFamilyRepository();
    stores = [new FakeFamilyDataStore(), new FakeFamilyDataStore()];
    useCase = new DeleteFamilyUseCase(familyRepository, stores, new DirectUnitOfWork());
    family = Family.create(FamilyName.of("Casa de Ñuñoa"), ownerId);
    family.addMemberFromInvitationData(memberId, Role.member());
    await familyRepository.add(family);
  });

  async function assertNothingDeleted() {
    assert.ok(await familyRepository.findById(family.id));
    assert.ok(stores.every((store) => store.erased.length === 0));
  }

  test("borra los datos de todos los contextos y la familia", async () => {
    await useCase.execute({
      familyId: family.id,
      confirmationName: " Casa de Ñuñoa ",
      deletedBy: ownerId,
    });

    assert.equal(await familyRepository.findById(family.id), null);
    for (const store of stores) {
      assert.deepEqual(store.erased, [{ id: family.id, name: "Casa de Ñuñoa" }]);
    }
  });

  test("si el nombre escrito no coincide no borra nada", async () => {
    for (const confirmationName of ["", "Casa", "casa de ñuñoa", "Casa de Nunoa"]) {
      await assert.rejects(
        useCase.execute({ familyId: family.id, confirmationName, deletedBy: ownerId }),
        DeletionNameMismatchError,
      );
    }
    await assertNothingDeleted();
  });

  test("un Integrante o alguien de fuera no puede, aunque escriba bien el nombre", async () => {
    for (const deletedBy of [memberId, UserId.generate()]) {
      await assert.rejects(
        useCase.execute({ familyId: family.id, confirmationName: "Casa de Ñuñoa", deletedBy }),
        InsufficientRoleError,
      );
    }
    await assertNothingDeleted();
  });

  test("falla si la familia ya no existe", async () => {
    await assert.rejects(
      useCase.execute({
        familyId: FamilyId.generate(),
        confirmationName: "Casa de Ñuñoa",
        deletedBy: ownerId,
      }),
      FamilyNotFoundError,
    );
  });
});
