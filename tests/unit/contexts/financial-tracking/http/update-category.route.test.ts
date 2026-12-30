// tests/unit/contexts/financial-tracking/http/rename-category.route.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import type { FastifyInstance } from "fastify";
import { Family } from "../../../../../src/contexts/family-access/domain/entities/family.js";
import { FamilyName } from "../../../../../src/contexts/family-access/domain/value-objects/family-name.js";
import { Role } from "../../../../../src/contexts/family-access/domain/value-objects/role.js";
import { UserId } from "../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { Category } from "../../../../../src/contexts/financial-tracking/domain/entities/category.js";
import { CategoryName } from "../../../../../src/contexts/financial-tracking/domain/value-objects/category-name.js";
import { FinancialItemType } from "../../../../../src/contexts/financial-tracking/domain/value-objects/financial-item-type.js";
import { buildApp } from "../../../../../src/platform/app.js";
import { FakeJwtService } from "../../../platform/auth/doubles/fake-jwt-service.js";
import { buildTestFamilyAccessDependencies } from "../../family-access/build-test-family-access-dependencies.js";
import { InMemoryFamilyRepository } from "../../family-access/doubles/in-memory-family.repository.js";
import { buildTestIdentityDependencies } from "../../identity/build-test-identity-dependencies.js";
import { buildTestFinancialTrackingDependencies } from "../build-test-financial-tracking-dependencies.js";
import { InMemoryCategoryRepository } from "../doubles/in-memory-category.repository.js";

describe("PATCH /families/:familyId/categories/:categoryId", () => {
  let app: FastifyInstance;
  let familyId: string;
  let categoryId: string;
  let ownerAuthorization: string;
  let memberAuthorization: string;

  beforeEach(async () => {
    const jwtService = new FakeJwtService();
    const ownerId = UserId.generate();
    const memberId = UserId.generate();
    const familyRepository = new InMemoryFamilyRepository();
    const categoryRepository = new InMemoryCategoryRepository();
    const family = Family.create(FamilyName.of("Familia Pérez"), ownerId);
    family.addMemberFromInvitationData(memberId, Role.member());
    family.pullDomainEvents();
    await familyRepository.save(family);

    const category = Category.create(
      family.id,
      FinancialItemType.Expense,
      CategoryName.of("Alimentación"),
    );
    category.pullDomainEvents();
    categoryRepository.add(category);

    familyId = family.id.toString();
    categoryId = category.id.toString();
    ownerAuthorization = `Bearer ${await jwtService.sign(ownerId)}`;
    memberAuthorization = `Bearer ${await jwtService.sign(memberId)}`;
    app = buildApp({
      jwtService,
      identity: buildTestIdentityDependencies(),
      familyAccess: buildTestFamilyAccessDependencies({ familyRepository }),
      financialTracking: buildTestFinancialTrackingDependencies({ categoryRepository }),
    });
  });

  test("actualiza el nombre de una categoría cuando lo solicita un Owner", async () => {
    const response = await app.inject({
      method: "PATCH",
      url: `/families/${familyId}/categories/${categoryId}`,
      headers: { authorization: ownerAuthorization },
      payload: { newName: "Supermercado" },
    });

    assert.equal(response.statusCode, 200);
    const body = JSON.parse(response.body);
    assert.equal(body.id, categoryId);
    assert.equal(body.name, "Supermercado");
    assert.equal(body.icon, null);
    assert.equal(body.status, "ACTIVE");
  });

  test("actualiza solo el ícono de una categoría", async () => {
    const response = await app.inject({
      method: "PATCH",
      url: `/families/${familyId}/categories/${categoryId}`,
      headers: { authorization: ownerAuthorization },
      payload: { newIcon: "shopping_cart" },
    });

    assert.equal(response.statusCode, 200);
    const body = JSON.parse(response.body);
    assert.equal(body.name, "Alimentación");
    assert.equal(body.icon, "shopping_cart");
  });

  test("quita el ícono de una categoría", async () => {
    const assignResponse = await app.inject({
      method: "PATCH",
      url: `/families/${familyId}/categories/${categoryId}`,
      headers: { authorization: ownerAuthorization },
      payload: { newIcon: "shopping_cart" },
    });
    assert.equal(assignResponse.statusCode, 200);

    const response = await app.inject({
      method: "PATCH",
      url: `/families/${familyId}/categories/${categoryId}`,
      headers: { authorization: ownerAuthorization },
      payload: { newIcon: null },
    });

    assert.equal(response.statusCode, 200);
    assert.equal(JSON.parse(response.body).icon, null);
  });

  test("asigna un color a la categoría", async () => {
    const response = await app.inject({
      method: "PATCH",
      url: `/families/${familyId}/categories/${categoryId}`,
      headers: { authorization: ownerAuthorization },
      payload: { newColor: "teal_500" },
    });

    assert.equal(response.statusCode, 200);
    assert.equal(JSON.parse(response.body).color, "teal_500");
  });

  test("al quitar el color con null vuelve al automático", async () => {
    const assignResponse = await app.inject({
      method: "PATCH",
      url: `/families/${familyId}/categories/${categoryId}`,
      headers: { authorization: ownerAuthorization },
      payload: { newColor: "teal_500" },
    });
    assert.equal(assignResponse.statusCode, 200);

    const response = await app.inject({
      method: "PATCH",
      url: `/families/${familyId}/categories/${categoryId}`,
      headers: { authorization: ownerAuthorization },
      payload: { newColor: null },
    });

    assert.equal(response.statusCode, 200);
    assert.equal(JSON.parse(response.body).color, "sage");
  });

  test("rechaza un color vacío", async () => {
    const response = await app.inject({
      method: "PATCH",
      url: `/families/${familyId}/categories/${categoryId}`,
      headers: { authorization: ownerAuthorization },
      payload: { newColor: "" },
    });

    assert.equal(response.statusCode, 400);
    assert.equal(JSON.parse(response.body).error, "HTTP.INVALID_REQUEST_BODY");
  });

  test("rechaza el renombrado solicitado por un Member", async () => {
    const response = await app.inject({
      method: "PATCH",
      url: `/families/${familyId}/categories/${categoryId}`,
      headers: { authorization: memberAuthorization },
      payload: { newName: "Supermercado" },
    });

    assert.equal(response.statusCode, 403);
  });

  test("rechaza un nombre duplicado", async () => {
    const createResponse = await app.inject({
      method: "POST",
      url: `/families/${familyId}/categories`,
      headers: { authorization: ownerAuthorization },
      payload: { type: "EXPENSE", name: "Transporte" },
    });
    assert.equal(createResponse.statusCode, 201);

    const response = await app.inject({
      method: "PATCH",
      url: `/families/${familyId}/categories/${categoryId}`,
      headers: { authorization: ownerAuthorization },
      payload: { newName: "transporte" },
    });

    assert.equal(response.statusCode, 409);
    assert.equal(JSON.parse(response.body).error, "FINANCIAL_TRACKING.DUPLICATE_CATEGORY_NAME");
  });

  test("rechaza un body sin campos de actualización", async () => {
    const response = await app.inject({
      method: "PATCH",
      url: `/families/${familyId}/categories/${categoryId}`,
      headers: { authorization: ownerAuthorization },
      payload: {},
    });

    assert.equal(response.statusCode, 400);
    assert.equal(JSON.parse(response.body).error, "HTTP.INVALID_REQUEST_BODY");
  });

  test("rechaza un ícono vacío", async () => {
    const response = await app.inject({
      method: "PATCH",
      url: `/families/${familyId}/categories/${categoryId}`,
      headers: { authorization: ownerAuthorization },
      payload: { newIcon: "" },
    });

    assert.equal(response.statusCode, 400);
    assert.equal(JSON.parse(response.body).error, "HTTP.INVALID_REQUEST_BODY");
  });
});
