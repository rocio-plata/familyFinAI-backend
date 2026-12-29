// src/platform/http/origin-probe.ts
// TEMPORAL (T-05 de seguridad): sirve para saber con qué cabecera llega el origen real detrás del
// alojamiento. Se elimina al publicar los límites de peticiones.

import type { IncomingHttpHeaders } from "node:http";
import type { FastifyInstance } from "fastify";

// solo las peticiones marcadas se registran: así no se guardan direcciones de otras personas
function readOrigin(headers: IncomingHttpHeaders, socket: string | undefined) {
  if (headers["x-ff-origin-probe"] !== "1") return null;

  return {
    socket,
    xForwardedFor: headers["x-forwarded-for"],
    cfConnectingIp: headers["cf-connecting-ip"],
    trueClientIp: headers["true-client-ip"],
  };
}

function registerOriginProbe(app: FastifyInstance): void {
  app.addHook("onRequest", async (request) => {
    const origin = readOrigin(request.headers, request.socket.remoteAddress);
    if (origin) request.log.info({ originProbe: origin }, "origin-probe");
  });
}

export { readOrigin, registerOriginProbe };
