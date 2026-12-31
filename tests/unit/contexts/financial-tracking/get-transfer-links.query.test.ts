// tests/unit/contexts/financial-tracking/get-transfer-links.query.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { GetFamilySummariesQuery } from "../../../../src/contexts/family-access/application/queries/get-family-summaries.query.js";
import { FamilyName } from "../../../../src/contexts/family-access/domain/value-objects/family-name.js";
import { Role } from "../../../../src/contexts/family-access/domain/value-objects/role.js";
import { UserId } from "../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { GetTransferLinksQuery } from "../../../../src/contexts/financial-tracking/application/queries/get-transfer-links.query.js";
import type { TransferParts } from "../../../../src/contexts/financial-tracking/application/transfer-access.js";
import { Transfer } from "../../../../src/contexts/financial-tracking/domain/entities/transfer.js";
import { TransferDirection } from "../../../../src/contexts/financial-tracking/domain/value-objects/transfer-direction.js";
import { TransferId } from "../../../../src/contexts/financial-tracking/domain/value-objects/transfer-id.js";
import { buildTransferScenario, type TransferScenario } from "./helpers/transfer-scenario.js";

describe("GetTransferLinksQuery", () => {
  let scenario: TransferScenario;
  let query: GetTransferLinksQuery;
  let parts: TransferParts;

  beforeEach(async () => {
    scenario = await buildTransferScenario();
    query = new GetTransferLinksQuery(
      scenario.transferRepository,
      new GetFamilySummariesQuery(scenario.familyRepository),
    );
    parts = await scenario.createTransfer.execute(scenario.outInput());
  });

  test("para quien está en las dos, cada parte apunta a la otra familia y se gestiona", async () => {
    const { own, counterpart, transfer } = parts;
    const links = await query.execute({
      items: [own, counterpart],
      viewerId: scenario.userId,
    });

    const ownLink = links.get(own.id.toString());
    assert.ok(ownLink?.transferId.equals(transfer.id));
    assert.equal(ownLink?.direction, TransferDirection.Out);
    assert.equal(ownLink?.counterpartFamilyName, "Personal");
    assert.ok(ownLink?.counterpartFamilyId?.equals(scenario.personal.id));
    assert.equal(ownLink?.linked, true);
    assert.equal(ownLink?.canManage, true);

    const counterpartLink = links.get(counterpart.id.toString());
    assert.equal(counterpartLink?.direction, TransferDirection.In);
    assert.equal(counterpartLink?.counterpartFamilyName, "Casa");
  });

  test("quien está en una sola familia ve el nombre de la otra pero no su id", async () => {
    const memberId = UserId.generate();
    scenario.home.family.addMemberFromInvitationData(memberId, Role.member());

    const links = await query.execute({ items: [parts.own], viewerId: memberId });

    const link = links.get(parts.own.id.toString());
    assert.equal(link?.counterpartFamilyName, "Personal");
    assert.equal(link?.counterpartFamilyId, null);
    assert.equal(link?.linked, true);
    assert.equal(link?.canManage, false);
  });

  test("sin nadie en común, cada parte es independiente y la gestiona su familia", async () => {
    const otherOwner = UserId.generate();
    const { family } = scenario.home;
    family.addMemberFromInvitationData(otherOwner, Role.owner());
    family.removeMember(scenario.userId, scenario.userId);

    const links = await query.execute({ items: [parts.own], viewerId: otherOwner });

    const link = links.get(parts.own.id.toString());
    assert.equal(link?.linked, false);
    assert.equal(link?.canManage, true);
    assert.equal(link?.counterpartFamilyName, "Personal");
    assert.equal(link?.counterpartFamilyId, null);
  });

  test("una transferencia ya separada no se vuelve a unir aunque haya alguien en común", async () => {
    const { transfer, own } = parts;
    const separated = Transfer.reconstitute({
      id: transfer.id.toString(),
      sourceFamilyId: transfer.sourceFamilyId.toString(),
      destinationFamilyId: transfer.destinationFamilyId.toString(),
      createdBy: transfer.createdBy.toString(),
      separatedAt: new Date(),
      deletedFamilyName: null,
      createdAt: transfer.createdAt,
    });
    scenario.transferRepository.findByIds = async () => [separated];

    const links = await query.execute({ items: [own], viewerId: scenario.userId });

    assert.equal(links.get(own.id.toString())?.linked, false);
    assert.equal(links.get(own.id.toString())?.canManage, true);
  });

  test("hace las mismas consultas con una transferencia que con muchas", async () => {
    const items = [parts.own];
    for (let index = 0; index < 10; index += 1) {
      const created = await scenario.createTransfer.execute(
        scenario.outInput({ id: TransferId.generate() }),
      );
      items.push(created.own);
    }
    const { transferRepository, familyRepository } = scenario;
    const calls = { transfers: 0, families: 0 };
    const findTransfers = transferRepository.findByIds.bind(transferRepository);
    transferRepository.findByIds = async (ids) => {
      calls.transfers += 1;
      return findTransfers(ids);
    };
    const findFamilies = familyRepository.findByIds.bind(familyRepository);
    familyRepository.findByIds = async (ids) => {
      calls.families += 1;
      return findFamilies(ids);
    };

    const links = await query.execute({ items, viewerId: scenario.userId });

    assert.equal(links.size, 11);
    assert.deepEqual(calls, { transfers: 1, families: 1 });
  });

  test("sin transferencias no consulta nada", async () => {
    scenario.transferRepository.findByIds = async () => assert.fail("no debe consultarse");

    const links = await query.execute({
      items: [{ id: parts.own.id, familyId: parts.own.familyId, transferId: null }],
      viewerId: scenario.userId,
    });

    assert.equal(links.size, 0);
  });

  test("usa el nombre actual de la otra familia", async () => {
    const { personal, familyRepository, userId } = scenario;
    const renamed = Object.create(personal.family, {
      name: { value: FamilyName.of("Mis cuentas") },
    });
    await familyRepository.add(renamed);

    const links = await query.execute({ items: [parts.own], viewerId: userId });
    assert.equal(links.get(parts.own.id.toString())?.counterpartFamilyName, "Mis cuentas");
  });

  test("si la otra familia se eliminó, conserva su nombre y la parte se gestiona sola", async () => {
    const { transfer, own } = parts;
    transfer.markFamilyDeleted("Personal", new Date());
    await scenario.transferRepository.save(transfer);
    await scenario.familyRepository.delete(scenario.personal.id);

    const links = await query.execute({ items: [own], viewerId: scenario.userId });

    const link = links.get(own.id.toString());
    assert.equal(link?.counterpartFamilyName, "Personal");
    assert.equal(link?.counterpartFamilyDeleted, true);
    assert.equal(link?.counterpartFamilyId, null);
    assert.equal(link?.linked, false);
    assert.equal(link?.canManage, true);
  });

  test("una familia que existe no se marca como eliminada", async () => {
    const links = await query.execute({ items: [parts.own], viewerId: scenario.userId });
    assert.equal(links.get(parts.own.id.toString())?.counterpartFamilyDeleted, false);
  });
});
