// /src/platform/auth/jwt.ts
import { jwtVerify, SignJWT } from "jose";
import type { UserId } from "../../contexts/family-access/domain/value-objects/user-id.js";
import type { JwtSigner, SignOptions } from "./jwt-signer.js";

interface JwtPayload {
  sub: string;
  // versión de sesión; los tokens emitidos antes de existir no la traen
  ver?: number;
  iat: number;
  exp: number;
}

class JwtService implements JwtSigner {
  constructor(private readonly secret: Uint8Array) {}

  async sign(userId: UserId, options?: SignOptions): Promise<string> {
    return new SignJWT({ ver: options?.version })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(userId.toString())
      .setIssuedAt()
      .setExpirationTime(options?.expiresIn ?? "15m")
      .sign(this.secret);
  }

  async verify(token: string): Promise<JwtPayload> {
    const { payload } = await jwtVerify(token, this.secret, { algorithms: ["HS256"] });
    return payload as unknown as JwtPayload;
  }
}

export type { JwtPayload };
export { JwtService };
