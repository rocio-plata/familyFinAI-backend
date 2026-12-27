// tests/unit/contexts/financial-tracking/update-transfer.usecase.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { GetFamilySummariesQuery } from "../../../../src/contexts/family-access/application/queries/get-family-summaries.query.js";
import { Role } from "../../../../src/contexts/family-access/domain/value-objects/role.js";
import { UserId } from "../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import {
  type UpdateTransferInput,
  UpdateTransferUseCase,
} from "../../../../src/contexts/financial-tracking/application/commands/update-transfer.usecase.js";
import type { TransferParts } from "../../../../src/contexts/financial-tracking/application/transfer-access.js";
import { TransferNotFoundError } from "../../../../src/contexts/financial-tracking/domain/errors/transfer-not-found.error.js";
import { TransferNotManageableError } from "../../../../src/contexts/financial-tracking/domain/errors/transfer-not-manageable.error.js";
import { Note } from "../../../../src/contexts/financial-tracking/domain/value-objects/note.js";
import { Title } from "../../../../src/contexts/financial-tracking/domain/value-objects/title.js";
import { TransactionDate } from "../../../../src/contexts/financial-tracking/domain/value-objects/transaction-date.js";
import { TransferId } from "../../../../src/contexts/financial-tracking/domain/value-objects/transfer-id.js";
import { DirectUnitOfWork } from "../../../../src/platform/db/unit-of-work.js";
import { Currency } from "../../../../src/shared-kernel/domain/currency.js";
import { Money } from "../../../../src/shared-kernel/domain/money.js";
import { buildTransferScenario, type TransferScenario } from "./helpers/transfer-scenario.js";

describe("UpdateTransferUseCase", () => {
  let scenario: TransferScenario;
  let useCase: UpdateTransferUseCase;
  let created: TransferParts;

  beforeEach(async () => {
    scenario = await buildTransferScenario();
    useCase = new UpdateTransferUseCase(
      scenario.transferRepository,
      scenario.itemRepository,
      scenario.categoryRepository,
      scenario.paymentMethodRepository,
      new GetFamilySummariesQuery(scenario.familyRepository),
      new DirectUnitOfWork(),
      scenario.eventBus,
    );
    created = await scenario.createTransfer.execute(scenario.outInput({ note: Note.of("Agosto") }));
    scenario.eventBus.publishedEvents.length = 0;
  });

  function input(overrides: Partial<UpdateTransferInput> = {}): UpdateTransferInput {
    return {
      familyId: scenario.home.id,
      transferId: created.transfer.id,
      requestedBy: scenario.userId,
      ...overrides,
    };
  }

  function eventNames(): string[] {
    return scenario.eventBus.publishedEvents.map((event) => event.constructor.name);
  }

  test("los datos comunes cambian en las dos partes", async () => {
    const occurredOn = TransactionDate.of(new Date("2026-07-15T12:00:00.000Z"));
    const { own, counterpart } = await useCase.execute(
      input({
        amount: Money.of(70000, Currency.default()),
        title: Title.of("Gastos comunes"),
        note: null,
        occurredOn,
      }),
    );

    for (const part of [own, counterpart]) {
      assert.equal(part.amount.amount, 70000);
      assert.equal(part.title.toString(), "Gastos comunes");
      assert.equal(part.note, null);
      assert.ok(part.occurredOn.equals(occurredOn));
      assert.ok(part.recordedBy.equals(scenario.userId));
    }
    assert.deepEqual(eventNames(), [
      "ItemAmountChanged",
      "ItemOccurredOnChanged",
      "ItemAmountChanged",
      "ItemOccurredOnChanged",
    ]);
  });

  test("cambiar un solo lado deja el otro intacto", async () => {
    const { home, personal } = scenario;
    const tagId = personal.income.tags[0]?.id ?? null;
    const { own, counterpart } = await useCase.execute(
      input({ counterpart: { category: { categoryId: personal.income.id, tagId } } }),
    );

    assert.equal(counterpart.categoryAssignment.tagId, tagId);
    assert.equal(own.categoryAssignment.tagId, null);
    assert.ok(own.categoryAssignment.categoryId.equals(home.expense.id));
    assert.deepEqual(eventNames(), ["ItemReclassified"]);
  });

  test("desde la otra familia, lo propio y lo ajeno se intercambian", async () => {
    const { personal } = scenario;
    const tagId = personal.income.tags[0]?.id ?? null;
    const { own, counterpart } = await useCase.execute(
      input({
        familyId: personal.id,
        own: { category: { categoryId: personal.income.id, tagId } },
      }),
    );

    assert.ok(own.id.equals(created.counterpart.id));
    assert.equal(own.categoryAssignment.tagId, tagId);
    assert.ok(counterpart.id.equals(created.own.id));
  });

  test("conserva lo archivado que no se cambia", async () => {
    scenario.home.expense.deprecate();
    scenario.home.paymentMethod.deprecate();

    const { own } = await useCase.execute(input({ title: Title.of("Otro") }));

    assert.equal(own.title.toString(), "Otro");
    assert.ok(own.categoryAssignment.categoryId.equals(scenario.home.expense.id));
  });

  test("si un lado no es válido no cambia ninguno e indica cuál", async () => {
    const { home, personal } = scenario;
    const cases = [
      {
        change: {
          counterpart: { category: { categoryId: home.income.id, tagId: null } },
        },
        code: "FINANCIAL_TRACKING.CATEGORY_NOT_FOUND",
        side: "COUNTERPART",
      },
      {
        change: { own: { category: { categoryId: home.income.id, tagId: null } } },
        code: "FINANCIAL_TRACKING.TRANSFER_CATEGORY_TYPE_MISMATCH",
        side: "OWN",
      },
      {
        change: { own: { paymentMethodId: personal.paymentMethod.id } },
        code: "FINANCIAL_TRACKING.PAYMENT_METHOD_NOT_FOUND",
        side: "OWN",
      },
      {
        change: { amount: Money.of(1, Currency.of("USD")) },
        code: "SHARED.CURRENCY_MISMATCH",
        side: "OWN",
      },
    ];

    for (const { change, code, side } of cases) {
      await assert.rejects(
        () => useCase.execute(input({ title: Title.of("No debe quedar"), ...change })),
        (error: { code: string; details?: { side: string } }) => {
          assert.equal(error.code, code);
          assert.equal(error.details?.side, side);
          return true;
        },
      );
    }
    for (const part of await scenario.itemRepository.findByTransferId(created.transfer.id)) {
      assert.equal(part.title.toString(), "Arriendo");
    }
    assert.equal(scenario.eventBus.publishedEvents.length, 0);
  });

  test("rechaza a quien está en una sola familia", async () => {
    const memberId = UserId.generate();
    scenario.home.family.addMemberFromInvitationData(memberId, Role.member());

    await assert.rejects(
      () => useCase.execute(input({ requestedBy: memberId, title: Title.of("Otro") })),
      TransferNotManageableError,
    );
  });

  test("rechaza una transferencia separada, inexistente o de otras familias", async () => {
    const third = await scenario.addFamily("Tercera");
    await assert.rejects(
      () => useCase.execute(input({ transferId: TransferId.generate() })),
      TransferNotFoundError,
    );
    await assert.rejects(
      () => useCase.execute(input({ familyId: third.id })),
      TransferNotFoundError,
    );

    created.transfer.separate(new Date());
    await assert.rejects(
      () => useCase.execute(input({ title: Title.of("Otro") })),
      TransferNotManageableError,
    );
  });

  test("si se separa o se elimina justo antes de guardar, no cambia nada", async () => {
    const { transferRepository } = scenario;
    transferRepository.findByIdForUpdate = async () => null;
    await assert.rejects(
      () => useCase.execute(input({ title: Title.of("Otro") })),
      TransferNotFoundError,
    );
    assert.equal(created.own.title.toString(), "Arriendo");
  });
});
