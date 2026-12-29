// tests/unit/platform/auth/doubles/fake-jwt-service.ts

import type { UserId } from "../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import type { JwtPayload } from "../../../../../src/platform/auth/jwt.js";
import type { JwtSigner, SignOptions } from "../../../../../src/platform/auth/jwt-signer.js";

class FakeJwtService implements JwtSigner {
  async sign(userId: UserId, options?: SignOptions): Promise<string> {
    // token "falso" pero determinístico, suficiente para tests — no valida criptografía real
    const version = options?.version ? `.${options.version}` : "";
    return `fake-jwt.${userId.toString()}${version}`;
  }

  async verify(token: string): Promise<JwtPayload> {
    const [, sub, ver] = token.split(".");
    if (!sub) throw new Error("Invalid fake token");
    return { sub, ver: Number(ver ?? 0), iat: Date.now(), exp: Date.now() + 900_000 };
  }
}

export { FakeJwtService };
