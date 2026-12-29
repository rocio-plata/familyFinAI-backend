// src/platform/http/security-headers.ts

import type { FastifyInstance } from "fastify";

const SECURITY_HEADERS = {
  "strict-transport-security": "max-age=31536000",
  "x-content-type-options": "nosniff",
  // la API solo devuelve datos: si un navegador abre una respuesta, que no ejecute ni cargue nada
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
};

function registerSecurityHeaders(app: FastifyInstance): void {
  app.addHook("onRequest", async (request, reply) => {
    // la documentación solo existe en local y necesita cargar sus propios recursos
    if (request.url.startsWith("/docs")) return;
    reply.headers(SECURITY_HEADERS);
  });
}

export { registerSecurityHeaders };
