// tests/unit/contexts/family-access/http/delete-family.route.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import type { FastifyInstance } from "fastify";
import { Family } from "../../../../../src/contexts/family-access/domain/entities/family.js";
import { FamilyName } from "../../../../../src/contexts/family-access/domain/value-objects/family-name.js";
import { Role } from "../../../../../src/contexts/family-access/domain/value-objects/role.js";
import { UserId } from "../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { buildApp } from "../../../../../src/platform/app.js";
import { FakeJwtService } from "../../../platform/auth/doubles/fake-jwt-service.js";
import { buildTestIdentityDependencies } from "../../identity/build-test-identity-dependencies.js";
import { buildTestFamilyAccessDependencies } from "../build-test-family-access-dependencies.js";
import { FakeFamilyDataStore } from "../doubles/fake-family-data-store.js";
import { InMemoryFamilyRepository } from "../doubles/in-memory-family.repository.js";

describe("Eliminar una familia", () => {
  const ownerId = UserId.generate();
  const memberId = UserId.generate();
  let app: FastifyInstance;
  let jwtService: FakeJwtService;
  let familyRepository: InMemoryFamilyRepository;
  let family: Family;

  beforeEach(async () => {
    jwtService = new FakeJwtService();
    familyRepository = new InMemoryFamilyRepository();
    app = buildApp({
      jwtService,
      identity: buildTestIdentityDependencies(),
      familyAccess: buildTestFamilyAccessDependencies({
        familyRepository,
        familyDataStores: [
          new FakeFamilyDataStore({ items: 12, categories: 5, paymentMethods: 3, transfers: 2 }),
          new FakeFamilyDataStore({ budgets: 4 }),
        ],
      }),
    });
    family = Family.create(FamilyName.of("Casa"), ownerId);
    family.addMemberFromInvitationData(memberId, Role.member());
    await familyRepository.add(family);
  });

  async function call(
    method: "GET" | "POST",
    path: string,
    userId: UserId | null,
    payload?: object,
  ) {
    return app.inject({
      method,
      url: `/families/${family.id.toString()}/${path}`,
      headers: userId ? { authorization: `Bearer ${await jwtService.sign(userId)}` } : {},
      ...(payload ? { payload } : {}),
    });
  }

  test("GET deletion-impact suma lo que aporta cada contexto y los miembros", async () => {
    const response = await call("GET", "deletion-impact", ownerId);

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), {
      items: 12,
      budgets: 4,
      categories: 5,
      paymentMethods: 3,
      members: 2,
      transfers: 2,
    });
  });

  test("POST deletion responde 204 y la familia deja de existir", async () => {
    const response = await call("POST", "deletion", ownerId, { confirmationName: "Casa" });

    assert.equal(response.statusCode, 204);
    assert.equal(await familyRepository.findById(family.id), null);
  });

  test("POST deletion responde 409 si el nombre no coincide", async () => {
    const response = await call("POST", "deletion", ownerId, { confirmationName: "Cas" });

    assert.equal(response.statusCode, 409);
    assert.equal(response.json().error, "FAMILY_ACCESS.DELETION_NAME_MISMATCH");
    assert.ok(await familyRepository.findById(family.id));
  });

  test("POST deletion exige el nombre", async () => {
    const response = await call("POST", "deletion", ownerId, {});

    assert.equal(response.statusCode, 400);
    assert.equal(response.json().error, "HTTP.INVALID_REQUEST_BODY");
  });

  test("las dos son solo para el Propietario", async () => {
    const attempts = [
      { userId: null, status: 401 },
      { userId: memberId, status: 403, error: "FAMILY.INSUFFICIENT_ROLE" },
      { userId: UserId.generate(), status: 403, error: "FAMILY.NOT_A_MEMBER" },
    ];
    for (const { userId, status, error } of attempts) {
      for (const response of [
        await call("GET", "deletion-impact", userId),
        await call("POST", "deletion", userId, { confirmationName: "Casa" }),
      ]) {
        assert.equal(response.statusCode, status);
        if (error) assert.equal(response.json().error, error);
      }
    }
    assert.ok(await familyRepository.findById(family.id));
  });
});
