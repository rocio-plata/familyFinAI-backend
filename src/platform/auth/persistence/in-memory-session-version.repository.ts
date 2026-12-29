// src/platform/auth/persistence/in-memory-session-version.repository.ts

import type { UserId } from "../../../contexts/family-access/domain/value-objects/user-id.js";
import type { SessionVersionRepository } from "../session-version.repository.js";

class InMemorySessionVersionRepository implements SessionVersionRepository {
  private readonly versions = new Map<string, number>();

  async current(userId: UserId): Promise<number> {
    return this.versions.get(userId.toString()) ?? 0;
  }

  async increment(userId: UserId): Promise<void> {
    this.versions.set(userId.toString(), (await this.current(userId)) + 1);
  }
}

export { InMemorySessionVersionRepository };
