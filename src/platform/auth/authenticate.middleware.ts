// /src/platform/auth/authenticate.middleware.ts
import type { FastifyReply, FastifyRequest } from "fastify";
import { UserId } from "../../contexts/family-access/domain/value-objects/user-id.js";
import { InvalidTokenError } from "./errors/invalid-token.error.js";
import { MissingTokenError } from "./errors/missing-token.error.js";
import type { JwtSigner } from "./jwt-signer.js";
import type { TokenService } from "./tokens.js";

function authenticate(jwtSigner: JwtSigner, tokenService: TokenService) {
  return async (request: FastifyRequest, _reply: FastifyReply) => {
    const authHeader = request.headers.authorization;
    const token = extractBearerToken(authHeader);
    request.log.debug(
      { authHeader: maskToken(authHeader), token: maskToken(token) },
      "authenticate: token recibido",
    );

    if (!token) throw new MissingTokenError();

    let version: number;
    try {
      const payload = await jwtSigner.verify(token);
      request.userId = UserId.of(payload.sub);
      version = payload.ver ?? 0;
    } catch (err) {
      request.log.debug({ err }, "authenticate: verificación de token fallida");
      throw new InvalidTokenError();
    }

    // fuera del try: un fallo de la base no es un token inválido
    if (!(await tokenService.isCurrentVersion(request.userId, version))) {
      throw new InvalidTokenError();
    }
  };
}

function extractBearerToken(header: string | undefined): string | null {
  if (!header?.startsWith("Bearer ")) return null;
  return header.slice("Bearer ".length);
}

// muestra solo el inicio/fin del valor para poder identificarlo en logs sin exponer la credencial completa
function maskToken(value: string | undefined | null): string {
  if (!value) return "<none>";
  if (value.length <= 12) return "***";
  return `${value.slice(0, 8)}...${value.slice(-4)}`;
}

export { authenticate };
