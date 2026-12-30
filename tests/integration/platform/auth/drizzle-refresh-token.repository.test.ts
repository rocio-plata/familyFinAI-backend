// tests/integration/platform/auth/drizzle-refresh-token.repository.test.ts
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { after, describe, test } from "node:test";
import { eq, sql } from "drizzle-orm";
import { UserId } from "../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { DrizzleRefreshTokenRepository } from "../../../../src/platform/auth/persistence/drizzle-refresh-token.repository.js";
import { RefreshToken } from "../../../../src/platform/auth/refresh-token.js";
import { refreshTokens } from "../../../../src/platform/auth/schema.js";
import { tokenDigest } from "../../../../src/platform/auth/token-digest.js";
import { db } from "../../../../src/platform/db/connection.js";

const hasDatabase = Boolean(process.env.DATABASE_URL);
const skip = hasDatabase ? false : "requiere DATABASE_URL";
const userId = UserId.of(randomUUID());

after(async () => {
  if (!hasDatabase) return;
  await db.delete(refreshTokens).where(eq(refreshTokens.userId, userId.toString()));
});

describe("DrizzleRefreshTokenRepository: la base no guarda credenciales utilizables", () => {
  test("guarda la huella y no el valor", { skip }, async () => {
    const repository = new DrizzleRefreshTokenRepository();
    const token = RefreshToken.generate(userId);

    await repository.save(token);

    const rows = await db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.userId, userId.toString()));
    assert.ok(!rows.some((row) => row.value === token.value));
    assert.ok(rows.some((row) => row.value === tokenDigest(token.value)));
    assert.equal(await repository.findByValue(tokenDigest(token.value)), null);
  });

  test("la migración convierte las sesiones ya abiertas a la misma huella", { skip }, async () => {
    const migration = await readFile(
      "src/platform/db/migrations/0020_hash_refresh_tokens.sql",
      "utf8",
    );
    const token = RefreshToken.generate(userId);
    const rollback = new Error("rollback");
    let migrated: string[] = [];

    // en una transacción que se deshace: la migración afecta a todas las filas
    await assert.rejects(
      db.transaction(async (tx) => {
        await tx.insert(refreshTokens).values({
          value: token.value,
          userId: userId.toString(),
          expiresAt: token.expiresAtValue,
        });
        await tx.execute(sql.raw(migration));
        const rows = await tx
          .select()
          .from(refreshTokens)
          .where(eq(refreshTokens.userId, userId.toString()));
        migrated = rows.map((row) => row.value);
        throw rollback;
      }),
      rollback,
    );

    assert.ok(migrated.includes(tokenDigest(token.value)));
    assert.ok(!migrated.includes(token.value));
  });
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

  test("cerrar todas borra las activas y conserva las ya usadas", { skip }, async () => {
    const repository = new DrizzleRefreshTokenRepository();
    const used = RefreshToken.generate(userId);
    const active = RefreshToken.generate(userId);
    used.revoke();
    await repository.save(used);
    await repository.save(active);

    await repository.revokeAllForUser(userId);

    assert.equal(await repository.findByValue(active.value), null);
    assert.equal((await repository.findByValue(used.value))?.isRevoked(), true);
  });
});
