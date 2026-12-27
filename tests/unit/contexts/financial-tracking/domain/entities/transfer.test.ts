// tests/unit/contexts/financial-tracking/domain/entities/transfer.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { FamilyId } from "../../../../../../src/contexts/family-access/domain/value-objects/family-id.js";
import { UserId } from "../../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { Transfer } from "../../../../../../src/contexts/financial-tracking/domain/entities/transfer.js";
import { TransferBetweenSameFamilyError } from "../../../../../../src/contexts/financial-tracking/domain/errors/transfer-between-same-family.error.js";
import { FinancialItemType } from "../../../../../../src/contexts/financial-tracking/domain/value-objects/financial-item-type.js";
import {
  TransferDirection,
  typeForDirection,
} from "../../../../../../src/contexts/financial-tracking/domain/value-objects/transfer-direction.js";
import { TransferId } from "../../../../../../src/contexts/financial-tracking/domain/value-objects/transfer-id.js";

describe("Transfer", () => {
  const own = FamilyId.generate();
  const counterpart = FamilyId.generate();

  function create(direction: TransferDirection): Transfer {
    return Transfer.create({
      id: TransferId.generate(),
      familyId: own,
      counterpartFamilyId: counterpart,
      direction,
      createdBy: UserId.generate(),
    });
  }

  test("al enviar, la familia que registra es el origen", () => {
    const transfer = create(TransferDirection.Out);

    assert.ok(transfer.sourceFamilyId.equals(own));
    assert.ok(transfer.destinationFamilyId.equals(counterpart));
    assert.equal(transfer.separatedAt, null);
  });

  test("al recibir, la familia que registra es el destino", () => {
    const transfer = create(TransferDirection.In);

    assert.ok(transfer.sourceFamilyId.equals(counterpart));
    assert.ok(transfer.destinationFamilyId.equals(own));
  });

  test("el sentido y la otra familia dependen de la familia desde la que se mira", () => {
    const transfer = create(TransferDirection.Out);

    assert.equal(transfer.directionFor(own), TransferDirection.Out);
    assert.equal(transfer.directionFor(counterpart), TransferDirection.In);
    assert.ok(transfer.counterpartOf(own).equals(counterpart));
    assert.ok(transfer.counterpartOf(counterpart).equals(own));
  });

  test("reconoce si una familia participa", () => {
    const transfer = create(TransferDirection.Out);

    assert.ok(transfer.involves(own));
    assert.ok(transfer.involves(counterpart));
    assert.equal(transfer.involves(FamilyId.generate()), false);
  });

  test("rechaza una transferencia de una familia a sí misma", () => {
    assert.throws(
      () =>
        Transfer.create({
          id: TransferId.generate(),
          familyId: own,
          counterpartFamilyId: own,
          direction: TransferDirection.Out,
          createdBy: UserId.generate(),
        }),
      TransferBetweenSameFamilyError,
    );
  });

  test("enviar es un gasto y recibir, un ingreso", () => {
    assert.equal(typeForDirection(TransferDirection.Out), FinancialItemType.Expense);
    assert.equal(typeForDirection(TransferDirection.In), FinancialItemType.Income);
  });
});
