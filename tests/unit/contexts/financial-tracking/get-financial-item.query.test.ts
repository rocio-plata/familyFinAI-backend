// tests/unit/contexts/financial-tracking/get-financial-item.query.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { FamilyId } from "../../../../src/contexts/family-access/domain/value-objects/family-id.js";
import { UserId } from "../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { GetFinancialItemQuery } from "../../../../src/contexts/financial-tracking/application/queries/get-financial-item.query.js";
import { FinancialItem } from "../../../../src/contexts/financial-tracking/domain/entities/financial-item.js";
import { CategoryAssignment } from "../../../../src/contexts/financial-tracking/domain/value-objects/category-assignment.js";
import { CategoryId } from "../../../../src/contexts/financial-tracking/domain/value-objects/category-id.js";
import { FinancialItemId } from "../../../../src/contexts/financial-tracking/domain/value-objects/financial-item-id.js";
import { FinancialItemType } from "../../../../src/contexts/financial-tracking/domain/value-objects/financial-item-type.js";
import { PaymentMethodId } from "../../../../src/contexts/financial-tracking/domain/value-objects/payment-method-id.js";
import { Title } from "../../../../src/contexts/financial-tracking/domain/value-objects/title.js";
import { TransactionDate } from "../../../../src/contexts/financial-tracking/domain/value-objects/transaction-date.js";
import { Currency } from "../../../../src/shared-kernel/domain/currency.js";
import { Money } from "../../../../src/shared-kernel/domain/money.js";
import { InMemoryFinancialItemRepository } from "./doubles/in-memory-financial-item.repository.js";

describe("GetFinancialItemQuery", () => {
  let repository: InMemoryFinancialItemRepository;
  let query: GetFinancialItemQuery;
  let familyId: FamilyId;
  let item: FinancialItem;

  beforeEach(async () => {
    repository = new InMemoryFinancialItemRepository();
    query = new GetFinancialItemQuery(repository);
    familyId = FamilyId.generate();
    item = FinancialItem.create(
      {
        familyId,
        recordedBy: UserId.generate(),
        paymentMethodId: PaymentMethodId.generate(),
        amount: Money.of(5000, Currency.default()),
        category: CategoryAssignment.of(CategoryId.generate()),
        title: Title.of("Supermercado"),
        occurredOn: TransactionDate.of(new Date("2026-08-01T12:00:00.000Z")),
      },
      FinancialItemType.Expense,
    );
    await repository.save(item);
  });

  test("devuelve el movimiento de la familia", async () => {
    const found = await query.execute({ familyId, itemId: item.id });

    assert.equal(found?.id.toString(), item.id.toString());
  });

  test("devuelve null si el movimiento no existe", async () => {
    const found = await query.execute({ familyId, itemId: FinancialItemId.generate() });

    assert.equal(found, null);
  });

  test("devuelve null si el movimiento pertenece a otra familia", async () => {
    const found = await query.execute({ familyId: FamilyId.generate(), itemId: item.id });

    assert.equal(found, null);
  });
});
