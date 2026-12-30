// /src/platform/auth/refresh-token.repository.ts

import type { UserId } from "../../contexts/family-access/domain/value-objects/user-id.js";
import type { RefreshToken } from "./refresh-token.js";

interface RefreshTokenRepository {
  save(token: RefreshToken): Promise<void>;
  findByValue(value: string): Promise<RefreshToken | null>;
  deleteByValue(value: string): Promise<void>;
  // borra las sesiones activas; las ya rotadas se conservan para detectar su reuso
  revokeAllForUser(userId: UserId): Promise<void>;
}

export type { RefreshTokenRepository };
