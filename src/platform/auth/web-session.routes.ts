// src/platform/auth/web-session.routes.ts
import type { FastifyInstance, onRequestAsyncHookHandler } from "fastify";
import type { UserId } from "../../contexts/family-access/domain/value-objects/user-id.js";
import type { LoginUseCase } from "../../contexts/identity/application/commands/login.usecase.js";
import { DomainError } from "../../shared-kernel/errors/domain-error.js";
import type { RegisterUserWithPersonalFamilyWorkflow } from "../workflows/register-user-with-personal-family.workflow.js";
import { InvalidRefreshTokenError } from "./errors/invalid-refresh-token.error.js";
import { WebClientRequiredError } from "./errors/web-client-required.error.js";
import type { TokenService } from "./tokens.js";
import {
  buildClearedSessionCookie,
  buildSessionCookie,
  readSessionCookie,
} from "./web-session-cookie.js";

interface WebSessionRoutesDependencies {
  tokenService: TokenService;
  registerWorkflow: RegisterUserWithPersonalFamilyWorkflow;
  loginUseCase: LoginUseCase;
}

// otro origen no puede enviar una cabecera propia sin CORS: protege de peticiones falsificadas
const requireWebClient: onRequestAsyncHookHandler = async (request, reply) => {
  reply.header("cache-control", "no-store");
  if (request.headers["x-familyfin-web"] !== "1") throw new WebClientRequiredError();
};

const nonEmptyString = { type: "string", minLength: 1 } as const;

// entrar de nuevo sustituye a la sesión que tuviera el navegador; el token de acceso se firma
// después de cerrarla, para que no nazca vencido
async function replaceSession(
  tokenService: TokenService,
  cookieHeader: string | undefined,
  userId: UserId,
  accessToken: string,
): Promise<string> {
  const previous = readSessionCookie(cookieHeader);
  if (!previous) return accessToken;

  await tokenService.revokeOne(previous.refreshToken);
  return tokenService.signAccessToken(userId);
}

function registerWebSessionRoutes(app: FastifyInstance, deps: WebSessionRoutesDependencies): void {
  app.post(
    "/auth/web/register",
    {
      onRequest: requireWebClient,
      schema: {
        body: {
          type: "object",
          required: ["email", "password", "displayName", "remember"],
          properties: {
            email: nonEmptyString,
            password: nonEmptyString,
            displayName: nonEmptyString,
            remember: { type: "boolean" },
          },
        },
      },
    },
    async (request, reply) => {
      const { email, password, displayName, remember } = request.body as {
        email: string;
        password: string;
        displayName: string;
        remember: boolean;
      };

      const { user, tokens, defaultFamilyId } = await deps.registerWorkflow.execute({
        email,
        password,
        displayName,
      });

      const accessToken = await replaceSession(
        deps.tokenService,
        request.headers.cookie,
        user.id,
        tokens.accessToken,
      );

      reply.header(
        "set-cookie",
        buildSessionCookie({ refreshToken: tokens.refreshToken, remember }),
      );
      return reply.code(201).send({
        userId: user.id.toString(),
        email: user.email.toString(),
        displayName: user.displayName.toString(),
        accessToken,
        defaultFamilyId: defaultFamilyId.toString(),
      });
    },
  );

  app.post(
    "/auth/web/login",
    {
      onRequest: requireWebClient,
      schema: {
        body: {
          type: "object",
          required: ["email", "password", "remember"],
          properties: {
            email: nonEmptyString,
            password: nonEmptyString,
            remember: { type: "boolean" },
          },
        },
      },
    },
    async (request, reply) => {
      const { email, password, remember } = request.body as {
        email: string;
        password: string;
        remember: boolean;
      };

      const { user, tokens } = await deps.loginUseCase.execute({ email, password });

      const accessToken = await replaceSession(
        deps.tokenService,
        request.headers.cookie,
        user.id,
        tokens.accessToken,
      );

      reply.header(
        "set-cookie",
        buildSessionCookie({ refreshToken: tokens.refreshToken, remember }),
      );
      return reply.code(200).send({
        userId: user.id.toString(),
        email: user.email.toString(),
        displayName: user.displayName.toString(),
        accessToken,
      });
    },
  );

  app.post("/auth/web/refresh", { onRequest: requireWebClient }, async (request, reply) => {
    try {
      const session = readSessionCookie(request.headers.cookie);
      if (!session) throw new InvalidRefreshTokenError();

      const { userId, tokens } = await deps.tokenService.rotate(session.refreshToken);

      reply.header(
        "set-cookie",
        buildSessionCookie({ refreshToken: tokens.refreshToken, remember: session.remember }),
      );
      return reply.code(200).send({ userId: userId.toString(), accessToken: tokens.accessToken });
    } catch (error) {
      // una sesión que ya no vale no se reintenta: se retira la cookie
      if (error instanceof DomainError) reply.header("set-cookie", buildClearedSessionCookie());
      throw error;
    }
  });

  app.post("/auth/web/logout", { onRequest: requireWebClient }, async (request, reply) => {
    const session = readSessionCookie(request.headers.cookie);
    if (session) await deps.tokenService.revokeOne(session.refreshToken);

    reply.header("set-cookie", buildClearedSessionCookie());
    return reply.code(204).send();
  });
}

export type { WebSessionRoutesDependencies };
export { registerWebSessionRoutes };
