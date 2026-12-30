// tests/unit/contexts/financial-tracking/http/get-financial-item.route.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import type { FastifyInstance } from "fastify";
import { Family } from "../../../../../src/contexts/family-access/domain/entities/family.js";
import { FamilyName } from "../../../../../src/contexts/family-access/domain/value-objects/family-name.js";
import { Role } from "../../../../../src/contexts/family-access/domain/value-objects/role.js";
import { UserId } from "../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { FinancialItem } from "../../../../../src/contexts/financial-tracking/domain/entities/financial-item.js";
import { CategoryAssignment } from "../../../../../src/contexts/financial-tracking/domain/value-objects/category-assignment.js";
import { CategoryId } from "../../../../../src/contexts/financial-tracking/domain/value-objects/category-id.js";
import { FinancialItemType } from "../../../../../src/contexts/financial-tracking/domain/value-objects/financial-item-type.js";
import { TagId } from "../../../../../src/contexts/financial-tracking/domain/value-objects/tag-id.js";
import { Title } from "../../../../../src/contexts/financial-tracking/domain/value-objects/title.js";
import { TransactionDate } from "../../../../../src/contexts/financial-tracking/domain/value-objects/transaction-date.js";
import { buildApp } from "../../../../../src/platform/app.js";
import { Currency } from "../../../../../src/shared-kernel/domain/currency.js";
import { Money } from "../../../../../src/shared-kernel/domain/money.js";
import { FakeJwtService } from "../../../platform/auth/doubles/fake-jwt-service.js";
import { buildTestFamilyAccessDependencies } from "../../family-access/build-test-family-access-dependencies.js";
import { InMemoryFamilyRepository } from "../../family-access/doubles/in-memory-family.repository.js";
import { buildTestIdentityDependencies } from "../../identity/build-test-identity-dependencies.js";
import { buildTestFinancialTrackingDependencies } from "../build-test-financial-tracking-dependencies.js";
import { InMemoryFinancialItemRepository } from "../doubles/in-memory-financial-item.repository.js";

describe("GET /families/:familyId/items/:itemId", () => {
  let app: FastifyInstance;
  let familyId: string;
  let memberAuthorization: string;
  let expenseCategoryId: CategoryId;
  let expenseTagId: TagId;
  let itemId: string;
  let otherFamilyItemId: string;

  beforeEach(async () => {
    const jwtService = new FakeJwtService();
    const ownerId = UserId.generate();
    const memberId = UserId.generate();
    const familyRepository = new InMemoryFamilyRepository();
    const financialItemRepository = new InMemoryFinancialItemRepository();
    const family = Family.create(FamilyName.of("Familia Pérez"), ownerId);
    family.addMemberFromInvitationData(memberId, Role.member());
    family.pullDomainEvents();
    await familyRepository.save(family);

    expenseCategoryId = CategoryId.generate();
    expenseTagId = TagId.generate();
    const otherFamilyItem = FinancialItem.create(
      {
        familyId: Family.create(FamilyName.of("Otra"), UserId.generate()).id,
        recordedBy: ownerId,
        amount: Money.of(1, Currency.default()),
        category: CategoryAssignment.of(CategoryId.generate()),
        title: Title.of("Ajeno"),
        occurredOn: TransactionDate.of(new Date("2026-08-01T12:00:00.000Z")),
      },
      FinancialItemType.Expense,
    );
    await financialItemRepository.save(otherFamilyItem);
    otherFamilyItemId = otherFamilyItem.id.toString();

    const item = FinancialItem.create(
      {
        familyId: family.id,
        recordedBy: memberId,
        amount: Money.of(5000, Currency.default()),
        category: CategoryAssignment.of(expenseCategoryId, expenseTagId),
        title: Title.of("Supermercado"),
        occurredOn: TransactionDate.of(new Date("2026-08-01T12:00:00.000Z")),
      },
      FinancialItemType.Expense,
    );
    await financialItemRepository.save(item);
    itemId = item.id.toString();
    await financialItemRepository.save(
      FinancialItem.create(
        {
          familyId: family.id,
          recordedBy: ownerId,
          amount: Money.of(500000, Currency.default()),
          category: CategoryAssignment.of(CategoryId.generate()),
          title: Title.of("Sueldo"),
          occurredOn: TransactionDate.of(new Date("2026-08-15T12:00:00.000Z")),
        },
        FinancialItemType.Income,
      ),
    );

    familyId = family.id.toString();
    memberAuthorization = `Bearer ${await jwtService.sign(memberId)}`;
    app = buildApp({
      jwtService,
      identity: buildTestIdentityDependencies(),
      familyAccess: buildTestFamilyAccessDependencies({ familyRepository }),
      financialTracking: buildTestFinancialTrackingDependencies({ financialItemRepository }),
    });
  });

  const get = (id: string, authorization = memberAuthorization) =>
    app.inject({
      method: "GET",
      url: `/families/${familyId}/items/${id}`,
      headers: { authorization },
    });

  test("devuelve el movimiento a un miembro, con la misma forma que la lista", async () => {
    const list = await app.inject({
      method: "GET",
      url: `/families/${familyId}/items`,
      headers: { authorization: memberAuthorization },
    });
    const listed = JSON.parse(list.body).find((item: { id: string }) => item.id === itemId);

    const response = await get(itemId);

    assert.equal(response.statusCode, 200);
    assert.deepEqual(JSON.parse(response.body), listed);
    assert.equal(listed.title, "Supermercado");
  });

  test("responde 404 si no existe", async () => {
    const response = await get("00000000-0000-4000-8000-000000000000");

    assert.equal(response.statusCode, 404);
    assert.equal(JSON.parse(response.body).error, "FINANCIAL_TRACKING.FINANCIAL_ITEM_NOT_FOUND");
  });

  test("no revela un movimiento de otra familia", async () => {
    const response = await get(otherFamilyItemId);

    assert.equal(response.statusCode, 404);
    assert.equal(JSON.parse(response.body).error, "FINANCIAL_TRACKING.FINANCIAL_ITEM_NOT_FOUND");
  });

  test("rechaza a quien no pertenece a la familia", async () => {
    const jwtService = new FakeJwtService();

    const response = await get(itemId, `Bearer ${await jwtService.sign(UserId.generate())}`);

    assert.equal(response.statusCode, 403);
  });
});
