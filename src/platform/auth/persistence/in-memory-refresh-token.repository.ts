// /src/platform/auth/persistence/in-memory-refresh-token.repository.ts
import type { UserId } from "../../../contexts/family-access/domain/value-objects/user-id.js";
import type { RefreshToken } from "../refresh-token.js";
import type { RefreshTokenRepository } from "../refresh-token.repository.js";

class InMemoryRefreshTokenRepository implements RefreshTokenRepository {
  private readonly tokens = new Map<string, RefreshToken>();

  async save(token: RefreshToken): Promise<void> {
    this.tokens.set(token.value, token);
  }

  async findByValue(value: string): Promise<RefreshToken | null> {
    return this.tokens.get(value) ?? null;
  }

  async deleteByValue(value: string): Promise<void> {
    this.tokens.delete(value);
  }

  async revokeAllForUser(userId: UserId): Promise<void> {
    for (const [value, token] of this.tokens) {
      if (token.userId.equals(userId) && !token.isRevoked()) this.tokens.delete(value);
    }
  }
}

export { InMemoryRefreshTokenRepository };
