// tests/unit/contexts/financial-tracking/family-transfers.store.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { FamilyTransfersStore } from "../../../../src/contexts/financial-tracking/application/family-transfers.store.js";
import type { TransferParts } from "../../../../src/contexts/financial-tracking/application/transfer-access.js";
import { buildTransferScenario, type TransferScenario } from "./helpers/transfer-scenario.js";

describe("FamilyTransfersStore", () => {
  let scenario: TransferScenario;
  let store: FamilyTransfersStore;
  let parts: TransferParts;

  beforeEach(async () => {
    scenario = await buildTransferScenario();
    store = new FamilyTransfersStore(scenario.transferRepository, scenario.itemRepository);
    parts = await scenario.createTransfer.execute(scenario.outInput());
  });

  test("borra la parte de la familia y conserva la otra con el nombre de la eliminada", async () => {
    await store.erase({ id: scenario.home.id, name: "Casa" });

    const { transfer, own, counterpart } = parts;
    assert.equal(await scenario.itemRepository.findById(own.id), null);
    assert.ok(await scenario.itemRepository.findById(counterpart.id));
    const kept = await scenario.transferRepository.findById(transfer.id);
    assert.equal(kept?.deletedFamilyName, "Casa");
    assert.ok(kept?.separatedAt);
  });

  test("al eliminar también la segunda familia no queda ni la transferencia", async () => {
    await store.erase({ id: scenario.home.id, name: "Casa" });
    await store.erase({ id: scenario.personal.id, name: "Personal" });

    assert.equal(await scenario.transferRepository.findById(parts.transfer.id), null);
    assert.equal(await scenario.itemRepository.findById(parts.counterpart.id), null);
  });
});
