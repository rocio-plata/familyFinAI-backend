// tests/unit/contexts/financial-tracking/delete-transfer.usecase.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { GetFamilySummariesQuery } from "../../../../src/contexts/family-access/application/queries/get-family-summaries.query.js";
import { Role } from "../../../../src/contexts/family-access/domain/value-objects/role.js";
import { UserId } from "../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { DeleteTransferUseCase } from "../../../../src/contexts/financial-tracking/application/commands/delete-transfer.usecase.js";
import type { TransferParts } from "../../../../src/contexts/financial-tracking/application/transfer-access.js";
import { TransferNotFoundError } from "../../../../src/contexts/financial-tracking/domain/errors/transfer-not-found.error.js";
import { TransferNotManageableError } from "../../../../src/contexts/financial-tracking/domain/errors/transfer-not-manageable.error.js";
import { ItemDeleted } from "../../../../src/contexts/financial-tracking/domain/events/item-deleted.event.js";
import { DirectUnitOfWork } from "../../../../src/platform/db/unit-of-work.js";
import { buildTransferScenario, type TransferScenario } from "./helpers/transfer-scenario.js";

describe("DeleteTransferUseCase", () => {
  let scenario: TransferScenario;
  let useCase: DeleteTransferUseCase;
  let created: TransferParts;

  beforeEach(async () => {
    scenario = await buildTransferScenario();
    useCase = new DeleteTransferUseCase(
      scenario.transferRepository,
      scenario.itemRepository,
      new GetFamilySummariesQuery(scenario.familyRepository),
      new DirectUnitOfWork(),
      scenario.eventBus,
    );
    created = await scenario.createTransfer.execute(scenario.outInput());
    scenario.eventBus.publishedEvents.length = 0;
  });

  test("elimina las dos partes y la transferencia desde cualquiera de las familias", async () => {
    const { transfer } = created;
    const input = {
      familyId: scenario.personal.id,
      transferId: transfer.id,
      requestedBy: scenario.userId,
    };
    await useCase.execute(input);

    assert.deepEqual(await scenario.itemRepository.findByTransferId(transfer.id), []);
    assert.equal(await scenario.transferRepository.findById(transfer.id), null);
    const events = scenario.eventBus.publishedEvents;
    assert.ok(events.every((event) => event instanceof ItemDeleted));
    assert.deepEqual(
      events.map((event) => (event as ItemDeleted).familyId).sort(),
      [scenario.home.id.toString(), scenario.personal.id.toString()].sort(),
    );
    await assert.rejects(() => useCase.execute(input), TransferNotFoundError);
  });

  test("rechaza a quien está en una sola familia sin eliminar nada", async () => {
    const memberId = UserId.generate();
    scenario.home.family.addMemberFromInvitationData(memberId, Role.member());

    await assert.rejects(
      () =>
        useCase.execute({
          familyId: scenario.home.id,
          transferId: created.transfer.id,
          requestedBy: memberId,
        }),
      TransferNotManageableError,
    );
    assert.equal((await scenario.itemRepository.findByTransferId(created.transfer.id)).length, 2);
  });
});
