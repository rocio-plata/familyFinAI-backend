// src/platform/auth/session-version.repository.ts

import type { UserId } from "../../contexts/family-access/domain/value-objects/user-id.js";

// sube cada vez que se cierra una sesión: los tokens de acceso de versiones anteriores dejan de valer
interface SessionVersionRepository {
  current(userId: UserId): Promise<number>;
  increment(userId: UserId): Promise<void>;
}

export type { SessionVersionRepository };
