// tests/unit/contexts/financial-tracking/create-transfer.usecase.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { NotAFamilyMemberError } from "../../../../src/contexts/family-access/domain/errors/not-a-family-member.error.js";
import { UserId } from "../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import type { CreateTransferInput } from "../../../../src/contexts/financial-tracking/application/commands/create-transfer.usecase.js";
import { CounterpartFamilyNotAccessibleError } from "../../../../src/contexts/financial-tracking/domain/errors/counterpart-family-not-accessible.error.js";
import { TransferAlreadyExistsError } from "../../../../src/contexts/financial-tracking/domain/errors/transfer-already-exists.error.js";
import { TransferBetweenSameFamilyError } from "../../../../src/contexts/financial-tracking/domain/errors/transfer-between-same-family.error.js";
import { ItemRecorded } from "../../../../src/contexts/financial-tracking/domain/events/item-recorded.event.js";
import { FinancialItemType } from "../../../../src/contexts/financial-tracking/domain/value-objects/financial-item-type.js";
import { Note } from "../../../../src/contexts/financial-tracking/domain/value-objects/note.js";
import { PaymentMethodId } from "../../../../src/contexts/financial-tracking/domain/value-objects/payment-method-id.js";
import { TransferDirection } from "../../../../src/contexts/financial-tracking/domain/value-objects/transfer-direction.js";
import { Currency } from "../../../../src/shared-kernel/domain/currency.js";
import { Money } from "../../../../src/shared-kernel/domain/money.js";
import { InvalidAmountError } from "../../../../src/shared-kernel/errors/invalid-amount.error.js";
import { buildTransferScenario, type TransferScenario } from "./helpers/transfer-scenario.js";

describe("CreateTransferUseCase", () => {
  let scenario: TransferScenario;

  beforeEach(async () => {
    scenario = await buildTransferScenario();
  });

  async function assertNothingRecorded(): Promise<void> {
    const { itemRepository, home, personal, eventBus } = scenario;
    assert.equal((await itemRepository.findByFamilyId(home.id)).length, 0);
    assert.equal((await itemRepository.findByFamilyId(personal.id)).length, 0);
    assert.equal(eventBus.publishedEvents.length, 0);
  }

  async function assertRejected(input: CreateTransferInput, code: string, side?: string) {
    await assert.rejects(
      () => scenario.createTransfer.execute(input),
      (error: { code: string; details?: { side: string } }) => {
        assert.equal(error.code, code);
        assert.equal(error.details?.side, side);
        return true;
      },
    );
    await assertNothingRecorded();
  }

  test("al enviar registra un gasto en la familia propia y un ingreso en la otra", async () => {
    const { home, personal, userId, itemRepository } = scenario;
    const homeTag = home.expense.tags[0]?.id ?? null;
    const input = scenario.outInput({
      note: Note.of("Agosto"),
      own: {
        categoryId: home.expense.id,
        tagId: homeTag,
        paymentMethodId: home.paymentMethod.id,
      },
    });

    const { own, counterpart, transfer } = await scenario.createTransfer.execute(input);

    assert.equal(own.type, FinancialItemType.Expense);
    assert.ok(own.familyId.equals(home.id));
    assert.ok(own.categoryAssignment.categoryId.equals(home.expense.id));
    assert.equal(own.categoryAssignment.tagId, homeTag);
    assert.ok(own.paymentMethodId.equals(home.paymentMethod.id));

    assert.equal(counterpart.type, FinancialItemType.Income);
    assert.ok(counterpart.familyId.equals(personal.id));
    assert.ok(counterpart.categoryAssignment.categoryId.equals(personal.income.id));
    assert.equal(counterpart.categoryAssignment.tagId, null);
    assert.ok(counterpart.paymentMethodId.equals(personal.paymentMethod.id));

    for (const part of [own, counterpart]) {
      assert.equal(part.amount.amount, 50000);
      assert.equal(part.title.toString(), "Arriendo");
      assert.equal(part.note?.toString(), "Agosto");
      assert.ok(part.occurredOn.equals(input.occurredOn));
      assert.ok(part.recordedBy.equals(userId));
      assert.ok(part.transferId?.equals(input.id));
    }
    assert.ok(transfer.sourceFamilyId.equals(home.id));
    assert.equal((await itemRepository.findByTransferId(input.id)).length, 2);
  });

  test("al recibir registra un ingreso en la familia propia y un gasto en la otra", async () => {
    const { home, personal } = scenario;

    const { own, counterpart, transfer } = await scenario.createTransfer.execute(
      scenario.outInput({
        direction: TransferDirection.In,
        own: {
          categoryId: home.income.id,
          tagId: null,
          paymentMethodId: home.paymentMethod.id,
        },
        counterpart: {
          categoryId: personal.expense.id,
          tagId: null,
          paymentMethodId: personal.paymentMethod.id,
        },
      }),
    );

    assert.equal(own.type, FinancialItemType.Income);
    assert.equal(counterpart.type, FinancialItemType.Expense);
    assert.ok(transfer.sourceFamilyId.equals(personal.id));
  });

  test("publica un ItemRecorded por cada parte", async () => {
    await scenario.createTransfer.execute(scenario.outInput());

    const { publishedEvents } = scenario.eventBus;
    assert.equal(publishedEvents.length, 2);
    assert.ok(publishedEvents.every((event) => event instanceof ItemRecorded));
  });

  test("no publica nada si falla la transacción", async () => {
    scenario.itemRepository.save = async () => {
      throw new Error("sin base de datos");
    };

    await assert.rejects(() => scenario.createTransfer.execute(scenario.outInput()));
    assert.equal(scenario.eventBus.publishedEvents.length, 0);
  });

  test("repetir el mismo envío devuelve la transferencia ya registrada", async () => {
    const input = scenario.outInput();
    const first = await scenario.createTransfer.execute(input);
    const second = await scenario.createTransfer.execute(input);

    assert.ok(second.own.id.equals(first.own.id));
    assert.ok(second.counterpart.id.equals(first.counterpart.id));
    assert.equal((await scenario.itemRepository.findByTransferId(input.id)).length, 2);
    assert.equal(scenario.eventBus.publishedEvents.length, 2);
  });

  test("repetir el envío funciona aunque la categoría se haya archivado entre medias", async () => {
    const input = scenario.outInput();
    const first = await scenario.createTransfer.execute(input);
    scenario.home.expense.deprecate();

    const second = await scenario.createTransfer.execute(input);
    assert.ok(second.own.id.equals(first.own.id));
  });

  test("si otra petición con el mismo id se adelanta, devuelve la suya", async () => {
    const input = scenario.outInput();
    const first = await scenario.createTransfer.execute(input);
    // la comprobación previa no la ve todavía; el alta descubre que ya existe
    const findById = scenario.transferRepository.findById.bind(scenario.transferRepository);
    let calls = 0;
    scenario.transferRepository.findById = async (id) => {
      calls += 1;
      return calls === 1 ? null : findById(id);
    };

    const second = await scenario.createTransfer.execute(input);
    assert.ok(second.own.id.equals(first.own.id));
    assert.equal(scenario.eventBus.publishedEvents.length, 2);
  });

  test("rechaza el mismo id con cualquier dato distinto", async () => {
    const input = scenario.outInput();
    await scenario.createTransfer.execute(input);
    const { home, personal } = scenario;
    const homeTag = home.expense.tags[0]?.id ?? null;
    const other = await scenario.addFamily("Otra");
    const changes: Partial<CreateTransferInput>[] = [
      { amount: Money.of(60000, Currency.default()) },
      { note: Note.of("Otra") },
      { own: { ...input.own, tagId: homeTag } },
      {
        counterpartFamilyId: other.id,
        counterpart: {
          categoryId: other.income.id,
          tagId: null,
          paymentMethodId: other.paymentMethod.id,
        },
      },
      {
        direction: TransferDirection.In,
        own: { ...input.own, categoryId: home.income.id },
        counterpart: { ...input.counterpart, categoryId: personal.expense.id },
      },
    ];

    for (const change of changes) {
      await assert.rejects(
        () => scenario.createTransfer.execute({ ...input, ...change }),
        TransferAlreadyExistsError,
      );
    }
    assert.equal(scenario.eventBus.publishedEvents.length, 2);
  });

  test("rechaza el id de la transferencia de otra persona", async () => {
    const input = scenario.outInput();
    await scenario.createTransfer.execute(input);
    const stranger = UserId.generate();
    const own = await scenario.addFamily("Ajena A", stranger);
    const counterpart = await scenario.addFamily("Ajena B", stranger);

    await assert.rejects(
      () =>
        scenario.createTransfer.execute({
          ...input,
          requestedBy: stranger,
          familyId: own.id,
          counterpartFamilyId: counterpart.id,
          own: {
            categoryId: own.expense.id,
            tagId: null,
            paymentMethodId: own.paymentMethod.id,
          },
          counterpart: {
            categoryId: counterpart.income.id,
            tagId: null,
            paymentMethodId: counterpart.paymentMethod.id,
          },
        }),
      TransferAlreadyExistsError,
    );
  });

  test("rechaza una transferencia a la misma familia", async () => {
    await assert.rejects(
      () =>
        scenario.createTransfer.execute(
          scenario.outInput({ counterpartFamilyId: scenario.home.id }),
        ),
      TransferBetweenSameFamilyError,
    );
    await assertNothingRecorded();
  });

  test("rechaza a quien no pertenece a las dos familias", async () => {
    const foreign = await scenario.addFamily("Ajena", UserId.generate());

    await assert.rejects(
      () => scenario.createTransfer.execute(scenario.outInput({ counterpartFamilyId: foreign.id })),
      CounterpartFamilyNotAccessibleError,
    );
    await assert.rejects(
      () => scenario.createTransfer.execute(scenario.outInput({ familyId: foreign.id })),
      NotAFamilyMemberError,
    );
    await assertNothingRecorded();
  });

  test("rechaza una moneda que no es la de las dos familias", async () => {
    const dollars = await scenario.addFamily("Dólares");
    dollars.family.changeDefaultCurrency(Currency.of("USD"), scenario.userId);

    await assertRejected(
      scenario.outInput({ counterpartFamilyId: dollars.id }),
      "SHARED.CURRENCY_MISMATCH",
      "COUNTERPART",
    );
    await assertRejected(
      scenario.outInput({ amount: Money.of(100, Currency.of("USD")) }),
      "SHARED.CURRENCY_MISMATCH",
      "OWN",
    );
  });

  test("rechaza un monto que no es positivo", async () => {
    await assert.rejects(
      () =>
        scenario.createTransfer.execute(
          scenario.outInput({ amount: Money.of(0, Currency.default()) }),
        ),
      InvalidAmountError,
    );
    await assertNothingRecorded();
  });

  test("indica de qué lado es una categoría que no sirve", async () => {
    const { home, personal } = scenario;
    const input = scenario.outInput();

    // categorías de la otra familia
    await assertRejected(
      { ...input, own: { ...input.own, categoryId: personal.expense.id } },
      "FINANCIAL_TRACKING.CATEGORY_NOT_FOUND",
      "OWN",
    );
    await assertRejected(
      { ...input, counterpart: { ...input.counterpart, categoryId: home.income.id } },
      "FINANCIAL_TRACKING.CATEGORY_NOT_FOUND",
      "COUNTERPART",
    );
    // del tipo contrario
    await assertRejected(
      { ...input, own: { ...input.own, categoryId: home.income.id } },
      "FINANCIAL_TRACKING.TRANSFER_CATEGORY_TYPE_MISMATCH",
      "OWN",
    );
    // archivada
    personal.income.deprecate();
    await assertRejected(input, "FINANCIAL_TRACKING.CATEGORY_NOT_ACTIVE", "COUNTERPART");
  });

  test("indica de qué lado es una etiqueta o un medio que no sirve", async () => {
    const { home, personal } = scenario;
    const input = scenario.outInput();
    const homeTag = home.expense.tags[0]?.id ?? null;

    await assertRejected(
      { ...input, counterpart: { ...input.counterpart, tagId: homeTag } },
      "FINANCIAL_TRACKING.TAG_DOES_NOT_BELONG_TO_CATEGORY",
      "COUNTERPART",
    );
    await assertRejected(
      { ...input, own: { ...input.own, paymentMethodId: personal.paymentMethod.id } },
      "FINANCIAL_TRACKING.PAYMENT_METHOD_NOT_FOUND",
      "OWN",
    );
    await assertRejected(
      { ...input, own: { ...input.own, paymentMethodId: PaymentMethodId.generate() } },
      "FINANCIAL_TRACKING.PAYMENT_METHOD_NOT_FOUND",
      "OWN",
    );
    personal.paymentMethod.deprecate();
    await assertRejected(input, "FINANCIAL_TRACKING.PAYMENT_METHOD_NOT_ACTIVE", "COUNTERPART");
  });
});
