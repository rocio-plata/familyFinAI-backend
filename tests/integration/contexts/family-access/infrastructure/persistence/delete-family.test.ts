// tests/integration/contexts/family-access/infrastructure/persistence/delete-family.test.ts
import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import { eq, inArray } from "drizzle-orm";
import { ChangeMemberRoleUseCase } from "../../../../../../src/contexts/family-access/application/commands/change-member-role.usecase.js";
import { DeleteFamilyUseCase } from "../../../../../../src/contexts/family-access/application/commands/delete-family.usecase.js";
import { GetFamilyDeletionImpactQuery } from "../../../../../../src/contexts/family-access/application/queries/get-family-deletion-impact.query.js";
import { Family } from "../../../../../../src/contexts/family-access/domain/entities/family.js";
import { FamilyNotFoundError } from "../../../../../../src/contexts/family-access/domain/errors/family-not-found.error.js";
import type { FamilyDataStore } from "../../../../../../src/contexts/family-access/domain/ports/family-data-store.port.js";
import { FamilyName } from "../../../../../../src/contexts/family-access/domain/value-objects/family-name.js";
import { Role } from "../../../../../../src/contexts/family-access/domain/value-objects/role.js";
import { UserId } from "../../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { DrizzleFamilyRepository } from "../../../../../../src/contexts/family-access/infrastructure/persistence/drizzle-family.repository.js";
import { families } from "../../../../../../src/contexts/family-access/infrastructure/persistence/schema.js";
import { FamilyTransfersStore } from "../../../../../../src/contexts/financial-tracking/application/family-transfers.store.js";
import { Category } from "../../../../../../src/contexts/financial-tracking/domain/entities/category.js";
import { FinancialItem } from "../../../../../../src/contexts/financial-tracking/domain/entities/financial-item.js";
import { PaymentMethod } from "../../../../../../src/contexts/financial-tracking/domain/entities/payment-method.js";
import { Transfer } from "../../../../../../src/contexts/financial-tracking/domain/entities/transfer.js";
import { CategoryAssignment } from "../../../../../../src/contexts/financial-tracking/domain/value-objects/category-assignment.js";
import { CategoryName } from "../../../../../../src/contexts/financial-tracking/domain/value-objects/category-name.js";
import { FinancialItemType } from "../../../../../../src/contexts/financial-tracking/domain/value-objects/financial-item-type.js";
import { PaymentMethodName } from "../../../../../../src/contexts/financial-tracking/domain/value-objects/payment-method-name.js";
import { Title } from "../../../../../../src/contexts/financial-tracking/domain/value-objects/title.js";
import { TransactionDate } from "../../../../../../src/contexts/financial-tracking/domain/value-objects/transaction-date.js";
import { TransferDirection } from "../../../../../../src/contexts/financial-tracking/domain/value-objects/transfer-direction.js";
import { TransferId } from "../../../../../../src/contexts/financial-tracking/domain/value-objects/transfer-id.js";
import { DrizzleCategoryRepository } from "../../../../../../src/contexts/financial-tracking/infrastructure/persistence/drizzle-category.repository.js";
import { DrizzleFinancialItemRepository } from "../../../../../../src/contexts/financial-tracking/infrastructure/persistence/drizzle-financial-item.repository.js";
import { DrizzlePaymentMethodRepository } from "../../../../../../src/contexts/financial-tracking/infrastructure/persistence/drizzle-payment-method.repository.js";
import { DrizzleTransferRepository } from "../../../../../../src/contexts/financial-tracking/infrastructure/persistence/drizzle-transfer.repository.js";
import {
  categories,
  financialItems,
  paymentMethods,
  transfers,
} from "../../../../../../src/contexts/financial-tracking/infrastructure/persistence/schema.js";
import { db, pool } from "../../../../../../src/platform/db/connection.js";
import { buildDrizzleFamilyDataStores } from "../../../../../../src/platform/db/family-data-stores.js";
import {
  DeadlockRetryUnitOfWork,
  DrizzleUnitOfWork,
} from "../../../../../../src/platform/db/unit-of-work.js";
import { InProcessEventBus } from "../../../../../../src/platform/events/in-process-event-bus.js";
import { Currency } from "../../../../../../src/shared-kernel/domain/currency.js";
import { Money } from "../../../../../../src/shared-kernel/domain/money.js";

const hasDatabase = Boolean(process.env.DATABASE_URL);
const skip = hasDatabase ? false : "requiere DATABASE_URL";

const familyRepository = new DrizzleFamilyRepository();
const itemRepository = new DrizzleFinancialItemRepository();
const transferRepository = new DrizzleTransferRepository();
const stores = [
  new FamilyTransfersStore(transferRepository, itemRepository),
  ...buildDrizzleFamilyDataStores(),
];
const familyIds: string[] = [];

/** Familia con una categoría, un medio de pago y un movimiento suelto. */
async function buildFamily(name: string, type: FinancialItemType) {
  const ownerId = UserId.generate();
  const memberId = UserId.generate();
  const family = Family.create(FamilyName.of(name), ownerId);
  family.addMemberFromInvitationData(memberId, Role.member());
  familyIds.push(family.id.toString());
  await familyRepository.add(family);

  const category = Category.create(family.id, type, CategoryName.of("Varios"));
  await new DrizzleCategoryRepository().save(category);
  const paymentMethod = PaymentMethod.create(family.id, PaymentMethodName.of("Efectivo"));
  await new DrizzlePaymentMethodRepository().save(paymentMethod);

  const buildItem = (transferId?: TransferId) =>
    FinancialItem.create(
      {
        familyId: family.id,
        recordedBy: ownerId,
        paymentMethodId: paymentMethod.id,
        amount: Money.of(1000, Currency.of("CLP")),
        category: CategoryAssignment.of(category.id),
        title: Title.of("Movimiento"),
        occurredOn: TransactionDate.of(new Date("2026-04-10T12:00:00Z")),
        ...(transferId ? { transferId } : {}),
      },
      type,
    );
  await itemRepository.save(buildItem());
  return { family, ownerId, memberId, buildItem };
}

type TestFamily = Awaited<ReturnType<typeof buildFamily>>;

function deletion({ family, ownerId }: TestFamily, dataStores: FamilyDataStore[] = stores) {
  return new DeleteFamilyUseCase(
    familyRepository,
    dataStores,
    new DeadlockRetryUnitOfWork(new DrizzleUnitOfWork()),
  ).execute({
    familyId: family.id,
    confirmationName: family.name.toString(),
    deletedBy: ownerId,
  });
}

const itemCount = ({ family }: TestFamily) =>
  db.$count(financialItems, eq(financialItems.familyId, family.id.toString()));

describe("Eliminar una familia (PostgreSQL)", () => {
  let home: TestFamily;
  let personal: TestFamily;
  let transferId: TransferId;

  beforeEach(async () => {
    if (skip) return;
    home = await buildFamily("Casa", FinancialItemType.Expense);
    personal = await buildFamily("Personal", FinancialItemType.Income);
    transferId = TransferId.generate();
    await transferRepository.add(
      Transfer.create({
        id: transferId,
        familyId: home.family.id,
        counterpartFamilyId: personal.family.id,
        direction: TransferDirection.Out,
        createdBy: home.ownerId,
      }),
    );
    await itemRepository.save(home.buildItem(transferId));
    await itemRepository.save(personal.buildItem(transferId));
  });

  after(async () => {
    if (!hasDatabase) return;
    await db.delete(financialItems).where(inArray(financialItems.familyId, familyIds));
    await db.delete(transfers).where(inArray(transfers.sourceFamilyId, familyIds));
    await db.delete(categories).where(inArray(categories.familyId, familyIds));
    await db.delete(paymentMethods).where(inArray(paymentMethods.familyId, familyIds));
    await db.delete(families).where(inArray(families.id, familyIds));
    await pool.end();
  });

  test("cuenta lo que se perderá", { skip }, async () => {
    const query = new GetFamilyDeletionImpactQuery(familyRepository, stores);

    assert.deepEqual(await query.execute({ familyId: home.family.id }), {
      items: 2,
      budgets: 0,
      categories: 1,
      paymentMethods: 1,
      transfers: 1,
      members: 2,
    });
  });

  test("si algo falla al final no se borra nada", { skip }, async () => {
    const failing: FamilyDataStore = {
      count: async () => ({}),
      erase: async () => {
        throw new Error("fallo provocado");
      },
    };

    await assert.rejects(deletion(home, [...stores, failing]), /fallo provocado/);

    assert.equal((await familyRepository.findById(home.family.id))?.members.length, 2);
    assert.equal(await itemCount(home), 2);
    assert.equal((await transferRepository.findById(transferId))?.separatedAt, null);
  });

  test("lo que se guarda a la vez no deja nada suelto ni recupera la familia", {
    skip,
  }, async () => {
    const changeRole = new ChangeMemberRoleUseCase(familyRepository, new InProcessEventBus());
    const results = await Promise.allSettled([
      deletion(home),
      ...Array.from({ length: 5 }, () => itemRepository.save(home.buildItem())),
      changeRole.execute({
        familyId: home.family.id,
        memberId: home.memberId,
        newRole: Role.owner(),
        changedBy: home.ownerId,
      }),
    ]);

    assert.equal(results[0]?.status, "fulfilled");
    assert.equal(await familyRepository.findById(home.family.id), null);
    assert.equal(await itemCount(home), 0);
    assert.equal(await itemCount(personal), 2);
  });

  test("dos eliminaciones de la misma familia: la segunda ya no la encuentra", {
    skip,
  }, async () => {
    const results = await Promise.allSettled([deletion(home), deletion(home)]);
    const rejected = results.filter((result) => result.status === "rejected");

    assert.equal(rejected.length, 1);
    assert.ok(rejected[0]?.reason instanceof FamilyNotFoundError);
  });

  test("dos familias con una transferencia en común se eliminan a la vez", { skip }, async () => {
    await Promise.all([deletion(home), deletion(personal)]);

    assert.equal(await transferRepository.findById(transferId), null);
    assert.equal(await itemCount(home), 0);
    assert.equal(await itemCount(personal), 0);
  });
});
