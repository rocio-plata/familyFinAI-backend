// tests/unit/contexts/financial-tracking/change-transfer-part.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { GetFamilySummariesQuery } from "../../../../src/contexts/family-access/application/queries/get-family-summaries.query.js";
import { Role } from "../../../../src/contexts/family-access/domain/value-objects/role.js";
import { UserId } from "../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { DeleteFinancialItemUseCase } from "../../../../src/contexts/financial-tracking/application/commands/delete-financial-item.usecase.js";
import { ReclassifyFinancialItemUseCase } from "../../../../src/contexts/financial-tracking/application/commands/reclassify-financial-item.usecase.js";
import { UpdateFinancialItemUseCase } from "../../../../src/contexts/financial-tracking/application/commands/update-financial-item.usecase.js";
import { GetTransferLinksQuery } from "../../../../src/contexts/financial-tracking/application/queries/get-transfer-links.query.js";
import type { TransferParts } from "../../../../src/contexts/financial-tracking/application/transfer-access.js";
import { TransferPartWriter } from "../../../../src/contexts/financial-tracking/application/transfer-part-writer.js";
import { ItemBelongsToTransferError } from "../../../../src/contexts/financial-tracking/domain/errors/item-belongs-to-transfer.error.js";
import { Title } from "../../../../src/contexts/financial-tracking/domain/value-objects/title.js";
import { DirectUnitOfWork } from "../../../../src/platform/db/unit-of-work.js";
import { buildTransferScenario, type TransferScenario } from "./helpers/transfer-scenario.js";

describe("Cambiar una sola parte de una transferencia", () => {
  let scenario: TransferScenario;
  let created: TransferParts;
  let summaries: GetFamilySummariesQuery;
  let operations: Record<"editar" | "reclasificar" | "eliminar", () => Promise<unknown>>;

  beforeEach(async () => {
    scenario = await buildTransferScenario();
    created = await scenario.createTransfer.execute(scenario.outInput());
    scenario.eventBus.publishedEvents.length = 0;
    summaries = new GetFamilySummariesQuery(scenario.familyRepository);
    const { itemRepository, categoryRepository, paymentMethodRepository, eventBus, home } =
      scenario;
    const writer = new TransferPartWriter(
      scenario.transferRepository,
      summaries,
      new DirectUnitOfWork(),
    );
    const target = { familyId: home.id, itemId: created.own.id };
    operations = {
      editar: () =>
        new UpdateFinancialItemUseCase(
          itemRepository,
          eventBus,
          paymentMethodRepository,
          writer,
        ).execute({ ...target, title: Title.of("Cambiado") }),
      reclasificar: () =>
        new ReclassifyFinancialItemUseCase(
          itemRepository,
          categoryRepository,
          eventBus,
          writer,
        ).execute({
          ...target,
          newCategoryId: home.expense.id,
          newTagId: home.expense.tags[0]?.id ?? null,
        }),
      eliminar: () =>
        new DeleteFinancialItemUseCase(itemRepository, eventBus, writer).execute(target),
    };
  });

  /** La persona en común sale de «Casa», donde queda otro propietario. */
  function leaveHome(): void {
    const { family } = scenario.home;
    family.addMemberFromInvitationData(UserId.generate(), Role.owner());
    family.removeMember(scenario.userId, scenario.userId);
  }

  for (const name of ["editar", "reclasificar", "eliminar"] as const) {
    test(`rechaza ${name} una parte vinculada sin cambiarla`, async () => {
      await assert.rejects(() => operations[name](), ItemBelongsToTransferError);

      const own = await scenario.itemRepository.findById(created.own.id);
      assert.equal(own?.title.toString(), "Arriendo");
      assert.equal(own?.categoryAssignment.tagId, null);
      assert.equal(created.transfer.separatedAt, null);
      assert.equal(scenario.eventBus.publishedEvents.length, 0);
    });

    test(`permite ${name} si ya nadie está en las dos familias, y deja la otra parte`, async () => {
      leaveHome();
      await operations[name]();

      assert.ok(created.transfer.separatedAt);
      const counterpart = await scenario.itemRepository.findById(created.counterpart.id);
      assert.equal(counterpart?.title.toString(), "Arriendo");
    });
  }

  test("tras un cambio independiente, volver a tener a alguien en común no las une", async () => {
    leaveHome();
    await operations.editar();
    const separatedAt = created.transfer.separatedAt;
    scenario.home.family.addMemberFromInvitationData(scenario.userId, Role.member());

    await operations.reclasificar();

    const links = await new GetTransferLinksQuery(scenario.transferRepository, summaries).execute({
      items: [created.own],
      viewerId: scenario.userId,
    });
    assert.equal(links.get(created.own.id.toString())?.linked, false);
    assert.equal(created.transfer.separatedAt, separatedAt);
  });

  test("sin cambios de por medio, volver a tener a alguien en común la recupera", async () => {
    leaveHome();
    scenario.home.family.addMemberFromInvitationData(scenario.userId, Role.member());

    await assert.rejects(() => operations.editar(), ItemBelongsToTransferError);
  });
});
