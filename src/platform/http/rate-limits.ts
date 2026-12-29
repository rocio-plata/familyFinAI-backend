// src/platform/http/rate-limits.ts

import rateLimit from "@fastify/rate-limit";
import type { FastifyInstance, FastifyRequest, RouteOptions } from "fastify";
import { AttemptLimiter, type Limit } from "./attempt-limiter.js";
import { clientKey } from "./client-ip.js";
import { TooManyRequestsError } from "./errors/too-many-requests.error.js";

type RateLimits = {
  general: Limit;
  register: Limit;
  failedPassword: Limit;
  // suma los fallos de todas las cuentas: frena probar una contraseña contra muchos correos
  failedPasswordPerOrigin: Limit;
};

const DEFAULT_RATE_LIMITS: RateLimits = {
  general: { max: 300, windowMs: 60_000 },
  register: { max: 5, windowMs: 60 * 60_000 },
  failedPassword: { max: 5, windowMs: 15 * 60_000 },
  failedPasswordPerOrigin: { max: 30, windowMs: 15 * 60_000 },
};

const REGISTER_ROUTES = ["POST /auth/register", "POST /auth/web/register"];
const PASSWORD_ROUTES = ["POST /auth/login", "POST /auth/web/login", "PATCH /me/password"];

function originOf(request: FastifyRequest): string {
  return clientKey(request.headers, request.ip);
}

// al entrar aún no hay usuario: se identifica por el correo que se intenta
function accountOf(request: FastifyRequest): string {
  const body = request.body as { email?: unknown } | null | undefined;
  if (typeof body?.email === "string") return body.email.trim().toLowerCase();
  return request.userId?.toString() ?? "";
}

// se añade detrás de los preHandler de la ruta: la autenticación ya se ha comprobado
function appendPreHandler(route: RouteOptions, hook: (request: FastifyRequest) => Promise<void>) {
  const current = route.preHandler;
  const list = Array.isArray(current) ? current : current ? [current] : [];
  route.preHandler = [...list, hook];
}

// debe llamarse antes de declarar las rutas, y estas declararse dentro de app.after()
function registerRateLimits(app: FastifyInstance, limits: RateLimits): void {
  const registrations = new AttemptLimiter(limits.register);
  const failures = new AttemptLimiter(limits.failedPassword);
  const originFailures = new AttemptLimiter(limits.failedPasswordPerOrigin);
  const takenKeys = new WeakMap<FastifyRequest, { origin: string; account: string }>();

  app.register(rateLimit, {
    max: limits.general.max,
    timeWindow: limits.general.windowMs,
    keyGenerator: originOf,
    errorResponseBuilder: (_request, context) => new TooManyRequestsError(context.ttl),
  });

  app.addHook("onRoute", (route) => {
    const id = `${route.method} ${route.url}`;

    if (REGISTER_ROUTES.includes(id)) {
      appendPreHandler(route, async (request) => registrations.take(originOf(request)));
    }
    if (PASSWORD_ROUTES.includes(id)) {
      appendPreHandler(route, async (request) => {
        const origin = originOf(request);
        const account = `${origin}|${accountOf(request)}`;
        originFailures.take(origin);
        try {
          failures.take(account);
        } catch (error) {
          originFailures.refund(origin);
          throw error;
        }
        takenKeys.set(request, { origin, account });
      });
    }
  });

  // solo cuentan los fallos. Acertar reinicia la cuenta pero no el total del origen: si no, bastaría
  // entrar con una cuenta propia para seguir probando otras
  app.addHook("onSend", async (request, reply, payload) => {
    const keys = takenKeys.get(request);
    if (keys === undefined) return payload;
    takenKeys.delete(request);

    if (reply.statusCode === 401) return payload;

    originFailures.refund(keys.origin);
    if (reply.statusCode < 300) failures.clear(keys.account);
    else failures.refund(keys.account);
    return payload;
  });
}

export type { RateLimits };
export { DEFAULT_RATE_LIMITS, registerRateLimits };
