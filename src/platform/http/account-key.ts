// src/platform/http/account-key.ts

import type { FastifyRequest } from "fastify";

// al entrar aún no hay usuario: se identifica por el correo que se intenta
function accountOf(request: FastifyRequest): string {
  const body = request.body as { email?: unknown } | null | undefined;
  if (typeof body?.email === "string") return body.email.trim().toLowerCase();
  return request.userId?.toString() ?? "";
}

export { accountOf };
