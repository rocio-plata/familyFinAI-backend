// tests/unit/contexts/family-access/get-family-summaries.query.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { GetFamilySummariesQuery } from "../../../../src/contexts/family-access/application/queries/get-family-summaries.query.js";
import { Family } from "../../../../src/contexts/family-access/domain/entities/family.js";
import { FamilyId } from "../../../../src/contexts/family-access/domain/value-objects/family-id.js";
import { FamilyName } from "../../../../src/contexts/family-access/domain/value-objects/family-name.js";
import { Role } from "../../../../src/contexts/family-access/domain/value-objects/role.js";
import { UserId } from "../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { InMemoryFamilyRepository } from "./doubles/in-memory-family.repository.js";

describe("GetFamilySummariesQuery", () => {
  test("devuelve nombre, moneda y miembros de las familias que existen", async () => {
    const repository = new InMemoryFamilyRepository();
    const ownerId = UserId.generate();
    const memberId = UserId.generate();
    const family = Family.create(FamilyName.of("Casa"), ownerId);
    family.addMemberFromInvitationData(memberId, Role.member());
    await repository.save(family);

    const missingId = FamilyId.generate();
    const summaries = await new GetFamilySummariesQuery(repository).execute({
      familyIds: [family.id, missingId],
    });

    assert.equal(summaries.size, 1);
    const summary = summaries.get(family.id.toString());
    assert.equal(summary?.name, "Casa");
    assert.equal(summary?.defaultCurrency.toString(), "CLP");
    assert.deepEqual(summary?.memberIds, new Set([ownerId.toString(), memberId.toString()]));
    assert.equal(summaries.has(missingId.toString()), false);
  });
});
