// src/platform/http/security-events.ts

import { createHmac, randomBytes } from "node:crypto";
import type { FastifyRequest } from "fastify";
import { accountOf } from "./account-key.js";
import { clientKey } from "./client-ip.js";

const EVENTS: Record<string, string> = {
  "IDENTITY.INVALID_CREDENTIALS": "failed-password",
  "HTTP.TOO_MANY_REQUESTS": "rate-limited",
  "AUTH.POSSIBLE_TOKEN_THEFT": "token-theft",
};

// clave propia de cada arranque: sin ella no se puede adivinar un correo a partir de su huella,
// a cambio de que las huellas solo se puedan comparar entre líneas del mismo arranque
const fingerprintKey = randomBytes(32);

function fingerprint(value: string): string | undefined {
  if (!value) return undefined;
  return createHmac("sha256", fingerprintKey).update(value).digest("hex").slice(0, 16);
}

function logSecurityEvent(request: FastifyRequest, code: string): void {
  const securityEvent = EVENTS[code];
  if (!securityEvent) return;

  request.log.warn(
    {
      securityEvent,
      origin: clientKey(request.headers, request.ip),
      account: fingerprint(accountOf(request)),
    },
    "security event",
  );
}

export { logSecurityEvent };
