// tests/unit/contexts/financial-tracking/http/get-default-payment-method.route.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import type { FastifyInstance } from "fastify";
import { Family } from "../../../../../src/contexts/family-access/domain/entities/family.js";
import type { FamilyId } from "../../../../../src/contexts/family-access/domain/value-objects/family-id.js";
import { FamilyName } from "../../../../../src/contexts/family-access/domain/value-objects/family-name.js";
import { UserId } from "../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { PaymentMethod } from "../../../../../src/contexts/financial-tracking/domain/entities/payment-method.js";
import { UserPaymentMethodPreference } from "../../../../../src/contexts/financial-tracking/domain/entities/user-payment-method-preference.js";
import { PaymentMethodName } from "../../../../../src/contexts/financial-tracking/domain/value-objects/payment-method-name.js";
import { buildApp } from "../../../../../src/platform/app.js";
import { FakeJwtService } from "../../../platform/auth/doubles/fake-jwt-service.js";
import { buildTestFamilyAccessDependencies } from "../../family-access/build-test-family-access-dependencies.js";
import { InMemoryFamilyRepository } from "../../family-access/doubles/in-memory-family.repository.js";
import { buildTestIdentityDependencies } from "../../identity/build-test-identity-dependencies.js";
import { buildTestFinancialTrackingDependencies } from "../build-test-financial-tracking-dependencies.js";
import { InMemoryPaymentMethodRepository } from "../doubles/in-memory-payment-method.repository.js";
import { InMemoryUserPaymentMethodPreferenceRepository } from "../doubles/in-memory-user-payment-method-preference.repository.js";

describe("GET /families/:familyId/me/default-payment-method", () => {
  let app: FastifyInstance;
  let jwtService: FakeJwtService;
  let familyId: FamilyId;
  let ownerId: UserId;
  let ownerAuthorization: string;
  let cash: PaymentMethod;
  let preferenceRepository: InMemoryUserPaymentMethodPreferenceRepository;

  beforeEach(async () => {
    jwtService = new FakeJwtService();
    ownerId = UserId.generate();
    const familyRepository = new InMemoryFamilyRepository();
    const paymentMethodRepository = new InMemoryPaymentMethodRepository();
    preferenceRepository = new InMemoryUserPaymentMethodPreferenceRepository();
    const family = Family.create(FamilyName.of("Familia Pérez"), ownerId);
    family.pullDomainEvents();
    await familyRepository.save(family);
    familyId = family.id;
    ownerAuthorization = `Bearer ${await jwtService.sign(ownerId)}`;

    cash = PaymentMethod.create(family.id, PaymentMethodName.of("Efectivo"));
    await paymentMethodRepository.save(cash);

    app = buildApp({
      jwtService,
      identity: buildTestIdentityDependencies(),
      familyAccess: buildTestFamilyAccessDependencies({ familyRepository }),
      financialTracking: buildTestFinancialTrackingDependencies({
        paymentMethodRepository,
        preferenceRepository,
      }),
    });
  });

  test("devuelve el medio de pago predeterminado del usuario", async () => {
    await preferenceRepository.save(UserPaymentMethodPreference.create(ownerId, familyId, cash.id));

    const response = await app.inject({
      method: "GET",
      url: `/families/${familyId.toString()}/me/default-payment-method`,
      headers: { authorization: ownerAuthorization },
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), {
      paymentMethodId: cash.id.toString(),
      paymentMethod: {
        id: cash.id.toString(),
        familyId: familyId.toString(),
        name: "Efectivo",
        status: "ACTIVE",
      },
    });
  });

  test("responde nulos cuando el usuario no tiene predeterminado", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/families/${familyId.toString()}/me/default-payment-method`,
      headers: { authorization: ownerAuthorization },
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { paymentMethodId: null, paymentMethod: null });
  });

  test("refleja el cambio hecho con el PUT", async () => {
    const url = `/families/${familyId.toString()}/me/default-payment-method`;
    const put = await app.inject({
      method: "PUT",
      url,
      headers: { authorization: ownerAuthorization },
      payload: { paymentMethodId: cash.id.toString() },
    });
    assert.equal(put.statusCode, 204);

    const response = await app.inject({
      method: "GET",
      url,
      headers: { authorization: ownerAuthorization },
    });

    assert.equal(response.json().paymentMethodId, cash.id.toString());
  });

  test("rechaza a quien no es miembro de la familia", async () => {
    const outsider = `Bearer ${await jwtService.sign(UserId.generate())}`;

    const response = await app.inject({
      method: "GET",
      url: `/families/${familyId.toString()}/me/default-payment-method`,
      headers: { authorization: outsider },
    });

    assert.equal(response.statusCode, 403);
    assert.equal(response.json().error, "FAMILY.NOT_A_MEMBER");
  });

  test("rechaza la solicitud sin token", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/families/${familyId.toString()}/me/default-payment-method`,
    });

    assert.equal(response.statusCode, 401);
  });
});
