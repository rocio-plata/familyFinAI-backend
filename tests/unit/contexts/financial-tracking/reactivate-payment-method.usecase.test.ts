// tests/unit/contexts/financial-tracking/reactivate-payment-method.usecase.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { GetFamilyMembershipQuery } from "../../../../src/contexts/family-access/application/queries/get-family-membership.query.js";
import { Family } from "../../../../src/contexts/family-access/domain/entities/family.js";
import { FamilyId } from "../../../../src/contexts/family-access/domain/value-objects/family-id.js";
import { FamilyName } from "../../../../src/contexts/family-access/domain/value-objects/family-name.js";
import { Role } from "../../../../src/contexts/family-access/domain/value-objects/role.js";
import { UserId } from "../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { ReactivatePaymentMethodUseCase } from "../../../../src/contexts/financial-tracking/application/commands/reactivate-payment-method.usecase.js";
import { PaymentMethod } from "../../../../src/contexts/financial-tracking/domain/entities/payment-method.js";
import { PaymentMethodNotFoundError } from "../../../../src/contexts/financial-tracking/domain/errors/payment-method-not-found.error.js";
import { CategoryStatus } from "../../../../src/contexts/financial-tracking/domain/value-objects/category-status.js";
import { PaymentMethodName } from "../../../../src/contexts/financial-tracking/domain/value-objects/payment-method-name.js";
import { InMemoryFamilyRepository } from "../family-access/doubles/in-memory-family.repository.js";
import { InMemoryPaymentMethodRepository } from "./doubles/in-memory-payment-method.repository.js";

async function archived(repository: InMemoryPaymentMethodRepository, familyId: FamilyId) {
  const paymentMethod = PaymentMethod.create(familyId, PaymentMethodName.of("Tarjeta"));
  paymentMethod.deprecate();
  await repository.save(paymentMethod);
  return paymentMethod;
}

async function createContext() {
  const ownerId = UserId.generate();
  const memberId = UserId.generate();
  const family = Family.create(FamilyName.of("Familia"), ownerId);
  family.addMemberFromInvitationData(memberId, Role.member());
  const familyRepository = new InMemoryFamilyRepository();
  await familyRepository.save(family);
  const paymentMethodRepository = new InMemoryPaymentMethodRepository();
  const useCase = new ReactivatePaymentMethodUseCase(
    paymentMethodRepository,
    new GetFamilyMembershipQuery(familyRepository),
  );

  return { family, ownerId, memberId, paymentMethodRepository, useCase };
}

describe("ReactivatePaymentMethodUseCase", () => {
  test("reactiva un medio archivado y lo guarda activo", async () => {
    const { family, ownerId, paymentMethodRepository, useCase } = await createContext();
    const paymentMethod = await archived(paymentMethodRepository, family.id);

    const reactivated = await useCase.execute({
      familyId: family.id,
      requestedBy: ownerId,
      paymentMethodId: paymentMethod.id,
    });

    assert.equal(reactivated.status, CategoryStatus.Active);
    assert.equal(
      (await paymentMethodRepository.findById(paymentMethod.id))?.status,
      CategoryStatus.Active,
    );
  });

  test("permite a un Member reactivar un medio", async () => {
    const { family, memberId, paymentMethodRepository, useCase } = await createContext();
    const paymentMethod = await archived(paymentMethodRepository, family.id);

    const reactivated = await useCase.execute({
      familyId: family.id,
      requestedBy: memberId,
      paymentMethodId: paymentMethod.id,
    });

    assert.equal(reactivated.status, CategoryStatus.Active);
  });

  test("reactivar un medio ya activo no cambia nada", async () => {
    const { family, ownerId, paymentMethodRepository, useCase } = await createContext();
    const paymentMethod = PaymentMethod.create(family.id, PaymentMethodName.of("Efectivo"));
    await paymentMethodRepository.save(paymentMethod);

    const result = await useCase.execute({
      familyId: family.id,
      requestedBy: ownerId,
      paymentMethodId: paymentMethod.id,
    });

    assert.equal(result.status, CategoryStatus.Active);
  });

  test("rechaza a un usuario que no pertenece a la familia", async () => {
    const { family, paymentMethodRepository, useCase } = await createContext();
    const paymentMethod = await archived(paymentMethodRepository, family.id);

    await assert.rejects(
      () =>
        useCase.execute({
          familyId: family.id,
          requestedBy: UserId.generate(),
          paymentMethodId: paymentMethod.id,
        }),
      { name: "InsufficientRoleError" },
    );
    assert.equal(
      (await paymentMethodRepository.findById(paymentMethod.id))?.status,
      CategoryStatus.Deprecated,
    );
  });

  test("rechaza un medio perteneciente a otra familia", async () => {
    const { family, ownerId, paymentMethodRepository, useCase } = await createContext();
    const foreign = await archived(paymentMethodRepository, FamilyId.generate());

    await assert.rejects(
      () =>
        useCase.execute({
          familyId: family.id,
          requestedBy: ownerId,
          paymentMethodId: foreign.id,
        }),
      PaymentMethodNotFoundError,
    );
    assert.equal(
      (await paymentMethodRepository.findById(foreign.id))?.status,
      CategoryStatus.Deprecated,
    );
  });
});
