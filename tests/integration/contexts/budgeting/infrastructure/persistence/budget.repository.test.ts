// tests/integration/contexts/budgeting/infrastructure/persistence/budget.repository.test.ts
import assert from "node:assert/strict";
import { after, afterEach, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { Budget } from "../../../../../../src/contexts/budgeting/domain/entities/budget.js";
import { DrizzleBudgetRepository } from "../../../../../../src/contexts/budgeting/infrastructure/persistence/drizzle-budget.repository.js";
import { budgets } from "../../../../../../src/contexts/budgeting/infrastructure/persistence/schema.js";
import type { FamilyId } from "../../../../../../src/contexts/family-access/domain/value-objects/family-id.js";
import { CategoryId } from "../../../../../../src/contexts/financial-tracking/domain/value-objects/category-id.js";
import { db, pool } from "../../../../../../src/platform/db/connection.js";
import { Currency } from "../../../../../../src/shared-kernel/domain/currency.js";
import { Money } from "../../../../../../src/shared-kernel/domain/money.js";
import { Period } from "../../../../../../src/shared-kernel/domain/period.js";
import { createTestFamily, deleteTestFamilies } from "../../../../test-families.js";

// Requiere DATABASE_URL apuntando a un Postgres real con las migraciones aplicadas.
const skip = process.env.DATABASE_URL ? false : "requiere DATABASE_URL";

const december = Period.of(2026, 12);
const january = Period.of(2027, 1);
const money = (amount: number) => Money.of(amount, Currency.of("CLP"));

describe("DrizzleBudgetRepository (PostgreSQL)", () => {
  const repository = new DrizzleBudgetRepository();
  const familyIds: FamilyId[] = [];

  async function newFamilyId() {
    const familyId = await createTestFamily();
    familyIds.push(familyId);
    return familyId;
  }

  afterEach(async () => {
    for (const familyId of familyIds.splice(0)) {
      await db.delete(budgets).where(eq(budgets.familyId, familyId.toString()));
    }
    await deleteTestFamilies();
  });

  after(async () => {
    if (!skip) await pool.end();
  });

  test("guarda, lista por mes, cambia el monto y elimina", { skip }, async () => {
    const familyId = await newFamilyId();
    const categoryId = CategoryId.generate();
    const budget = Budget.create(familyId, categoryId, december, money(1000));
    await repository.insert(budget);
    await repository.insert(Budget.create(familyId, categoryId, january, money(2000)));

    budget.changeLimitAmount(money(1500));
    await repository.updateLimitAmount(budget);

    const listed = await repository.findByFamilyIdAndPeriod(familyId, december);
    assert.equal(listed.length, 1);
    assert.equal(listed[0]?.limitAmount.amount, 1500);
    assert.equal((await repository.findById(budget.id))?.period.toString(), "2026-12");

    await repository.delete(budget.id);
    assert.equal(await repository.findById(budget.id), null);
    assert.equal((await repository.findByFamilyIdAndPeriod(familyId, january)).length, 1);
    await repository.insert(Budget.create(familyId, categoryId, december, money(1)));
  });

  test("rechaza duplicados, incluso simultáneos", { skip }, async () => {
    const familyId = await newFamilyId();
    const categoryId = CategoryId.generate();
    const results = await Promise.allSettled(
      [1, 2].map((amount) =>
        repository.insert(Budget.create(familyId, categoryId, december, money(amount))),
      ),
    );

    const rejected = results.filter((result) => result.status === "rejected");
    assert.equal(rejected.length, 1);
    assert.equal(rejected[0]?.reason.name, "DuplicateBudgetError");
  });

  test("la copia a un mes es todo o nada y no se repite", { skip }, async () => {
    const familyId = await newFamilyId();
    const categoryId = CategoryId.generate();
    const build = () => [
      Budget.create(familyId, categoryId, january, money(1)),
      Budget.create(familyId, CategoryId.generate(), january, money(2)),
    ];

    const duplicated = [...build(), Budget.create(familyId, categoryId, january, money(3))];
    await assert.rejects(repository.insertIntoEmptyPeriod(familyId, january, duplicated));
    assert.deepEqual(await repository.findByFamilyIdAndPeriod(familyId, january), []);

    const results = await Promise.allSettled([
      repository.insertIntoEmptyPeriod(familyId, january, build()),
      repository.insertIntoEmptyPeriod(familyId, january, build()),
    ]);
    const rejected = results.filter((result) => result.status === "rejected");
    assert.equal(rejected.length, 1);
    assert.equal(rejected[0]?.reason.name, "BudgetPeriodNotEmptyError");
    assert.equal((await repository.findByFamilyIdAndPeriod(familyId, january)).length, 2);
  });

  test("elimina por categoría y detecta presupuestos desde un mes", { skip }, async () => {
    const familyId = await newFamilyId();
    const categoryId = CategoryId.generate();
    await repository.insert(Budget.create(familyId, categoryId, december, money(1)));

    assert.equal(await repository.existsByFamilyIdFromPeriod(familyId, december), true);
    assert.equal(await repository.existsByFamilyIdFromPeriod(familyId, january), false);

    await repository.deleteByCategoryId(familyId, categoryId);
    assert.equal(await repository.existsByFamilyIdFromPeriod(familyId, december), false);
  });
});
