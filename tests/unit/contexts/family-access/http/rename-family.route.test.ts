// tests/unit/contexts/family-access/http/rename-family.route.test.ts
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
import { InMemoryFamilyRepository } from "../doubles/in-memory-family.repository.js";

describe("PATCH /families/:familyId", () => {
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
      familyAccess: buildTestFamilyAccessDependencies({ familyRepository }),
    });
    family = Family.create(FamilyName.of("Casa"), ownerId);
    family.addMemberFromInvitationData(memberId, Role.member());
    await familyRepository.add(family);
  });

  async function rename(payload: object, userId: UserId | null = ownerId) {
    return app.inject({
      method: "PATCH",
      url: `/families/${family.id.toString()}`,
      headers: userId ? { authorization: `Bearer ${await jwtService.sign(userId)}` } : {},
      payload,
    });
  }

  test("responde 204 y el nombre nuevo sale en mis familias", async () => {
    const response = await rename({ name: "Casa nueva" });

    assert.equal(response.statusCode, 204);
    const mine = await app.inject({
      method: "GET",
      url: "/me/families",
      headers: { authorization: `Bearer ${await jwtService.sign(memberId)}` },
    });
    assert.equal(mine.json()[0].name, "Casa nueva");
  });

  test("solo el Propietario puede", async () => {
    assert.equal((await rename({ name: "Otra" }, null)).statusCode, 401);

    const asMember = await rename({ name: "Otra" }, memberId);
    assert.equal(asMember.statusCode, 403);
    assert.equal(asMember.json().error, "FAMILY.INSUFFICIENT_ROLE");

    const asOutsider = await rename({ name: "Otra" }, UserId.generate());
    assert.equal(asOutsider.statusCode, 403);
    assert.equal(asOutsider.json().error, "FAMILY.NOT_A_MEMBER");
  });

  test("rechaza un nombre inválido o ausente", async () => {
    for (const name of ["   ", "x".repeat(61)]) {
      const response = await rename({ name });
      assert.equal(response.statusCode, 400);
      assert.equal(response.json().error, "FAMILY_ACCESS.INVALID_FAMILY_NAME");
    }
    const missing = await rename({});
    assert.equal(missing.statusCode, 400);
    assert.equal(missing.json().error, "HTTP.INVALID_REQUEST_BODY");
  });
});
