// tests/unit/contexts/financial-tracking/get-default-payment-method.query.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { FamilyId } from "../../../../src/contexts/family-access/domain/value-objects/family-id.js";
import { UserId } from "../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { GetDefaultPaymentMethodQuery } from "../../../../src/contexts/financial-tracking/application/queries/get-default-payment-method.query.js";
import { PaymentMethod } from "../../../../src/contexts/financial-tracking/domain/entities/payment-method.js";
import { UserPaymentMethodPreference } from "../../../../src/contexts/financial-tracking/domain/entities/user-payment-method-preference.js";
import { CategoryStatus } from "../../../../src/contexts/financial-tracking/domain/value-objects/category-status.js";
import { PaymentMethodId } from "../../../../src/contexts/financial-tracking/domain/value-objects/payment-method-id.js";
import { PaymentMethodName } from "../../../../src/contexts/financial-tracking/domain/value-objects/payment-method-name.js";
import { InMemoryPaymentMethodRepository } from "./doubles/in-memory-payment-method.repository.js";
import { InMemoryUserPaymentMethodPreferenceRepository } from "./doubles/in-memory-user-payment-method-preference.repository.js";

describe("GetDefaultPaymentMethodQuery", () => {
  let paymentMethodRepository: InMemoryPaymentMethodRepository;
  let preferenceRepository: InMemoryUserPaymentMethodPreferenceRepository;
  let query: GetDefaultPaymentMethodQuery;
  let familyId: FamilyId;
  let userId: UserId;
  let cash: PaymentMethod;

  beforeEach(async () => {
    paymentMethodRepository = new InMemoryPaymentMethodRepository();
    preferenceRepository = new InMemoryUserPaymentMethodPreferenceRepository();
    query = new GetDefaultPaymentMethodQuery(preferenceRepository, paymentMethodRepository);
    familyId = FamilyId.generate();
    userId = UserId.generate();
    cash = PaymentMethod.create(familyId, PaymentMethodName.of("Efectivo"));
    await paymentMethodRepository.save(cash);
  });

  test("devuelve el medio de pago predeterminado del usuario en la familia", async () => {
    await preferenceRepository.save(UserPaymentMethodPreference.create(userId, familyId, cash.id));

    const result = await query.execute({ userId, familyId });

    assert.equal(result?.id.toString(), cash.id.toString());
    assert.equal(result?.name.toString(), "Efectivo");
    assert.equal(result?.status, CategoryStatus.Active);
  });

  test("devuelve null si el usuario no tiene predeterminado en la familia", async () => {
    const result = await query.execute({ userId, familyId });

    assert.equal(result, null);
  });

  test("no mezcla el predeterminado de otro usuario", async () => {
    await preferenceRepository.save(
      UserPaymentMethodPreference.create(UserId.generate(), familyId, cash.id),
    );

    const result = await query.execute({ userId, familyId });

    assert.equal(result, null);
  });

  test("devuelve null si el medio de pago ya no existe o es de otra familia", async () => {
    await preferenceRepository.save(
      UserPaymentMethodPreference.create(userId, familyId, PaymentMethodId.generate()),
    );
    assert.equal(await query.execute({ userId, familyId }), null);

    const foreign = PaymentMethod.create(FamilyId.generate(), PaymentMethodName.of("Ajeno"));
    await paymentMethodRepository.save(foreign);
    await preferenceRepository.save(
      UserPaymentMethodPreference.create(userId, familyId, foreign.id),
    );
    assert.equal(await query.execute({ userId, familyId }), null);
  });
});
