// src/platform/auth/persistence/drizzle-session-version.repository.ts

import { eq, sql } from "drizzle-orm";
import type { UserId } from "../../../contexts/family-access/domain/value-objects/user-id.js";
import { db } from "../../db/connection.js";
import { sessionVersions } from "../schema.js";
import type { SessionVersionRepository } from "../session-version.repository.js";

class DrizzleSessionVersionRepository implements SessionVersionRepository {
  async current(userId: UserId): Promise<number> {
    const row = await db.query.sessionVersions.findFirst({
      where: eq(sessionVersions.userId, userId.toString()),
    });
    return row?.version ?? 0;
  }

  async increment(userId: UserId): Promise<void> {
    await db
      .insert(sessionVersions)
      .values({ userId: userId.toString(), version: 1 })
      .onConflictDoUpdate({
        target: sessionVersions.userId,
        set: { version: sql`${sessionVersions.version} + 1` },
      });
  }
}

export { DrizzleSessionVersionRepository };
