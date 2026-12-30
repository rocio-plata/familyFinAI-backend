// platform/auth/persistence/drizzle-refresh-token.repository.ts
import { and, eq, isNull } from "drizzle-orm";
import type { UserId } from "../../../contexts/family-access/domain/value-objects/user-id.js";
import { db } from "../../../platform/db/connection.js";
import { RefreshToken } from "../refresh-token.js";
import type { RefreshTokenRepository } from "../refresh-token.repository.js";
import { refreshTokens } from "../schema.js";
import { tokenDigest } from "../token-digest.js";

class DrizzleRefreshTokenRepository implements RefreshTokenRepository {
  async save(token: RefreshToken): Promise<void> {
    await db
      .insert(refreshTokens)
      .values({
        value: tokenDigest(token.value),
        userId: token.userId.toString(),
        expiresAt: token.expiresAtValue, // ver nota, mismo caso que passwordHashValue
        revokedAt: token.isRevoked() ? new Date() : null,
      })
      .onConflictDoUpdate({
        target: refreshTokens.value,
        set: { revokedAt: token.isRevoked() ? new Date() : null },
      });
  }

  async findByValue(value: string): Promise<RefreshToken | null> {
    const row = await db.query.refreshTokens.findFirst({
      where: eq(refreshTokens.value, tokenDigest(value)),
    });
    if (!row) return null;

    return RefreshToken.reconstitute({
      // el token recibido, no la huella guardada: al volver a guardarlo se calcula de nuevo
      value,
      userId: row.userId,
      expiresAt: row.expiresAt,
      revokedAt: row.revokedAt,
    });
  }

  async deleteByValue(value: string): Promise<void> {
    await db.delete(refreshTokens).where(eq(refreshTokens.value, tokenDigest(value)));
  }

  async revokeAllForUser(userId: UserId): Promise<void> {
    // las activas se borran: presentarlas después no es un robo. Las ya rotadas se conservan
    await db
      .delete(refreshTokens)
      .where(and(eq(refreshTokens.userId, userId.toString()), isNull(refreshTokens.revokedAt)));
  }
}

export { DrizzleRefreshTokenRepository };
