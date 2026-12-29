// tests/integration/platform/auth/drizzle-refresh-token.repository.test.ts
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { UserId } from "../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { DrizzleRefreshTokenRepository } from "../../../../src/platform/auth/persistence/drizzle-refresh-token.repository.js";
import { RefreshToken } from "../../../../src/platform/auth/refresh-token.js";
import { refreshTokens } from "../../../../src/platform/auth/schema.js";
import { db } from "../../../../src/platform/db/connection.js";

const hasDatabase = Boolean(process.env.DATABASE_URL);
const skip = hasDatabase ? false : "requiere DATABASE_URL";
const userId = UserId.of(randomUUID());

after(async () => {
  if (!hasDatabase) return;
  await db.delete(refreshTokens).where(eq(refreshTokens.userId, userId.toString()));
});

describe("DrizzleRefreshTokenRepository.deleteByValue", () => {
  test("borra solo la credencial indicada", { skip }, async () => {
    const repository = new DrizzleRefreshTokenRepository();
    const web = RefreshToken.generate(userId);
    const app = RefreshToken.generate(userId);
    await repository.save(web);
    await repository.save(app);

    await repository.deleteByValue(web.value);

    assert.equal(await repository.findByValue(web.value), null);
    assert.equal((await repository.findByValue(app.value))?.isRevoked(), false);
  });
});
