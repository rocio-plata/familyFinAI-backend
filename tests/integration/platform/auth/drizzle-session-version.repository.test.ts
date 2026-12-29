// tests/integration/platform/auth/drizzle-session-version.repository.test.ts

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { UserId } from "../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { DrizzleSessionVersionRepository } from "../../../../src/platform/auth/persistence/drizzle-session-version.repository.js";

describe("DrizzleSessionVersionRepository", { skip: !process.env.DATABASE_URL }, () => {
  test("empieza en 0 y cuenta aumentos simultáneos sin perder ninguno", async () => {
    const repository = new DrizzleSessionVersionRepository();
    const userId = UserId.generate();

    assert.equal(await repository.current(userId), 0);
    await Promise.all([repository.increment(userId), repository.increment(userId)]);

    assert.equal(await repository.current(userId), 2);
  });
});
