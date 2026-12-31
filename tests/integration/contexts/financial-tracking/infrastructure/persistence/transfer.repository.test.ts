// tests/integration/contexts/financial-tracking/infrastructure/persistence/transfer.repository.test.ts
import assert from "node:assert/strict";
import { after, describe, test } from "node:test";
import { eq, inArray } from "drizzle-orm";
import { UserId } from "../../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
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
import { db } from "../../../../../../src/platform/db/connection.js";
import { DrizzleUnitOfWork } from "../../../../../../src/platform/db/unit-of-work.js";
import { Currency } from "../../../../../../src/shared-kernel/domain/currency.js";
import { Money } from "../../../../../../src/shared-kernel/domain/money.js";
import { createTestFamily, deleteTestFamilies } from "../../../../test-families.js";

const hasDatabase = Boolean(process.env.DATABASE_URL);
const skip = hasDatabase ? false : "requiere DATABASE_URL";

const categoryRepository = new DrizzleCategoryRepository();
const paymentMethodRepository = new DrizzlePaymentMethodRepository();
const itemRepository = new DrizzleFinancialItemRepository();
const transferRepository = new DrizzleTransferRepository();
const unitOfWork = new DrizzleUnitOfWork();
const createdFamilyIds: string[] = [];

after(async () => {
  if (!hasDatabase || createdFamilyIds.length === 0) return;
  await db.delete(financialItems).where(inArray(financialItems.familyId, createdFamilyIds));
  await db.delete(transfers).where(inArray(transfers.sourceFamilyId, createdFamilyIds));
  await db.delete(categories).where(inArray(categories.familyId, createdFamilyIds));
  await db.delete(paymentMethods).where(inArray(paymentMethods.familyId, createdFamilyIds));
  await deleteTestFamilies();
});

async function buildSide(type: FinancialItemType) {
  const familyId = await createTestFamily();
  createdFamilyIds.push(familyId.toString());
  const category = Category.create(familyId, type, CategoryName.of("Transferencias"));
  const paymentMethod = PaymentMethod.create(familyId, PaymentMethodName.of("Transferencia"));
  await categoryRepository.save(category);
  await paymentMethodRepository.save(paymentMethod);
  return { familyId, category, paymentMethod, type };
}

type Side = Awaited<ReturnType<typeof buildSide>>;

function buildItem(side: Side, transferId: TransferId): FinancialItem {
  return FinancialItem.create(
    {
      familyId: side.familyId,
      recordedBy: UserId.generate(),
      paymentMethodId: side.paymentMethod.id,
      amount: Money.of(50000, Currency.default()),
      category: CategoryAssignment.of(side.category.id),
      title: Title.of("Arriendo"),
      occurredOn: TransactionDate.of(new Date("2026-01-15T12:00:00.000Z")),
      transferId,
    },
    side.type,
  );
}

async function buildTransfer() {
  const source = await buildSide(FinancialItemType.Expense);
  const destination = await buildSide(FinancialItemType.Income);
  const transfer = Transfer.create({
    id: TransferId.generate(),
    familyId: source.familyId,
    counterpartFamilyId: destination.familyId,
    direction: TransferDirection.Out,
    createdBy: UserId.generate(),
  });
  return { source, destination, transfer };
}

describe("Persistencia Drizzle de transferencias (integración)", () => {
  test("guarda las dos partes y las recupera por su transferencia", { skip }, async () => {
    const { source, destination, transfer } = await buildTransfer();
    const expense = buildItem(source, transfer.id);
    const income = buildItem(destination, transfer.id);

    await unitOfWork.run(async (tx) => {
      assert.equal(await transferRepository.add(transfer, tx), true);
      await itemRepository.save(expense, tx);
      await itemRepository.save(income, tx);
    });

    const found = await transferRepository.findById(transfer.id);
    assert.ok(found?.sourceFamilyId.equals(source.familyId));
    assert.ok(found?.destinationFamilyId.equals(destination.familyId));
    assert.ok(found?.createdBy.equals(transfer.createdBy));
    assert.equal(found?.separatedAt, null);

    const parts = await itemRepository.findByTransferId(transfer.id);
    assert.deepEqual(
      parts.map((part) => part.id.toString()).sort(),
      [expense.id.toString(), income.id.toString()].sort(),
    );
    assert.ok(parts.every((part) => part.transferId?.equals(transfer.id)));

    const byIds = await transferRepository.findByIds([transfer.id, TransferId.generate()]);
    assert.equal(byIds.length, 1);
    assert.deepEqual(await transferRepository.findByIds([]), []);
  });

  test("si falla la segunda parte no queda ninguna fila", { skip }, async () => {
    const { source, transfer } = await buildTransfer();
    const expense = buildItem(source, transfer.id);
    // un segundo gasto de la misma transferencia viola el índice único (transfer_id, type)
    const duplicatedExpense = buildItem(source, transfer.id);

    await assert.rejects(() =>
      unitOfWork.run(async (tx) => {
        await transferRepository.add(transfer, tx);
        await itemRepository.save(expense, tx);
        await itemRepository.save(duplicatedExpense, tx);
      }),
    );

    assert.equal(await transferRepository.findById(transfer.id), null);
    assert.equal(await itemRepository.findById(expense.id), null);
    assert.equal(await itemRepository.findById(duplicatedExpense.id), null);
  });

  test("no vuelve a añadir una transferencia con el mismo id", { skip }, async () => {
    const { source, destination, transfer } = await buildTransfer();
    assert.equal(await transferRepository.add(transfer), true);

    const sameId = Transfer.create({
      id: transfer.id,
      familyId: destination.familyId,
      counterpartFamilyId: source.familyId,
      direction: TransferDirection.Out,
      createdBy: UserId.generate(),
    });
    assert.equal(await transferRepository.add(sameId), false);

    const found = await transferRepository.findById(transfer.id);
    assert.ok(found?.sourceFamilyId.equals(source.familyId));
  });

  test("dos altas simultáneas con el mismo id registran una sola", { skip }, async () => {
    const { source, destination, transfer } = await buildTransfer();
    const register = () =>
      unitOfWork.run(async (tx) => {
        if (!(await transferRepository.add(transfer, tx))) return false;
        await itemRepository.save(buildItem(source, transfer.id), tx);
        await itemRepository.save(buildItem(destination, transfer.id), tx);
        return true;
      });

    const results = await Promise.all([register(), register()]);

    assert.deepEqual(results.sort(), [false, true]);
    assert.equal((await itemRepository.findByTransferId(transfer.id)).length, 2);
  });

  test("una edición que falla a medias no cambia ninguna parte", { skip }, async () => {
    const { source, destination, transfer } = await buildTransfer();
    const expense = buildItem(source, transfer.id);
    const income = buildItem(destination, transfer.id);
    await transferRepository.add(transfer);
    await itemRepository.save(expense);
    await itemRepository.save(income);

    await assert.rejects(
      () =>
        unitOfWork.run(async (tx) => {
          expense.updateTitle(Title.of("Cambiado"));
          await itemRepository.save(expense, tx);
          throw new Error("corte antes de la segunda parte");
        }),
      /corte/,
    );

    for (const part of await itemRepository.findByTransferId(transfer.id)) {
      assert.equal(part.title.toString(), "Arriendo");
    }
  });

  test("editar espera a una eliminación en curso y ya no la encuentra", { skip }, async () => {
    const { transfer } = await buildTransfer();
    await transferRepository.add(transfer);
    let reader: Promise<Transfer | null> | undefined;

    await unitOfWork.run(async (tx) => {
      assert.ok(await transferRepository.findByIdForUpdate(transfer.id, tx));
      reader = unitOfWork.run((other) => transferRepository.findByIdForUpdate(transfer.id, other));
      await transferRepository.delete(transfer.id, tx);
    });

    assert.equal(await reader, null);
  });

  test("encuentra la última que registró una persona en un sentido", { skip }, async () => {
    const { source, destination, transfer } = await buildTransfer();
    const criteria = {
      sourceFamilyId: source.familyId,
      destinationFamilyId: destination.familyId,
      createdBy: transfer.createdBy,
    };
    async function register(occurredOn: string, createdBy = transfer.createdBy) {
      const added = Transfer.create({
        id: TransferId.generate(),
        familyId: source.familyId,
        counterpartFamilyId: destination.familyId,
        direction: TransferDirection.Out,
        createdBy,
      });
      await transferRepository.add(added);
      for (const side of [source, destination]) {
        const item = buildItem(side, added.id);
        item.updateOccurredOn(TransactionDate.of(new Date(occurredOn)));
        await itemRepository.save(item);
      }
      return added;
    }
    assert.equal(await transferRepository.findLatest(criteria), null);

    const newest = await register("2026-03-01T12:00:00.000Z");
    await register("2026-02-01T12:00:00.000Z");
    await register("2026-04-01T12:00:00.000Z", UserId.generate());
    assert.ok((await transferRepository.findLatest(criteria))?.id.equals(newest.id));

    const sameDate = await register("2026-03-01T12:00:00.000Z");
    assert.ok((await transferRepository.findLatest(criteria))?.id.equals(sameDate.id));
    sameDate.separate(new Date());
    await transferRepository.save(sameDate);
    assert.ok((await transferRepository.findLatest(criteria))?.id.equals(newest.id));

    const opposite = await transferRepository.findLatest({
      ...criteria,
      sourceFamilyId: destination.familyId,
      destinationFamilyId: source.familyId,
    });
    assert.equal(opposite, null);
  });

  test("guarda la separación", { skip }, async () => {
    const { transfer } = await buildTransfer();
    await transferRepository.add(transfer);
    const separatedAt = new Date("2026-08-01T10:00:00.000Z");
    transfer.separate(separatedAt);
    await transferRepository.save(transfer);

    const found = await transferRepository.findById(transfer.id);
    assert.equal(found?.separatedAt?.getTime(), separatedAt.getTime());
  });

  test("un movimiento normal no lleva transferencia", { skip }, async () => {
    const side = await buildSide(FinancialItemType.Expense);
    const item = FinancialItem.create(
      {
        familyId: side.familyId,
        recordedBy: UserId.generate(),
        paymentMethodId: side.paymentMethod.id,
        amount: Money.of(1000, Currency.default()),
        category: CategoryAssignment.of(side.category.id),
        title: Title.of("Pan"),
        occurredOn: TransactionDate.of(new Date("2026-01-15T12:00:00.000Z")),
      },
      side.type,
    );
    await itemRepository.save(item);

    assert.equal((await itemRepository.findById(item.id))?.transferId, null);
    const [row] = await db
      .select()
      .from(financialItems)
      .where(eq(financialItems.id, item.id.toString()));
    assert.equal(row?.transferId, null);
  });

  test("guarda el nombre de la familia eliminada y encuentra las de una familia", {
    skip,
  }, async () => {
    const { source, destination, transfer } = await buildTransfer();
    await transferRepository.add(transfer);

    transfer.markFamilyDeleted("Vacaciones", new Date());
    await transferRepository.save(transfer);

    for (const side of [source, destination]) {
      const found = await unitOfWork.run((tx) =>
        transferRepository.findByFamilyIdForUpdate(side.familyId, tx),
      );
      assert.equal(found.length, 1);
      assert.equal(found[0]?.deletedFamilyName, "Vacaciones");
      assert.ok(found[0]?.separatedAt);
    }
  });
});
