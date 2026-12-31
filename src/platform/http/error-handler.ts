// /src/platform/http/error-handler.ts
import type { FastifyError, FastifyInstance } from "fastify";
import { DomainError } from "../../shared-kernel/errors/domain-error.js";
import { resolveHttpStatus } from "./domain-error-http-status.js";
import { TooManyRequestsError } from "./errors/too-many-requests.error.js";
import { logSecurityEvent } from "./security-events.js";

/** Se eliminó la familia mientras se guardaba algo suyo: la base rechaza la escritura. */
function isDeletedFamilyViolation(error: Error): boolean {
  const { code, constraint } = (error.cause ?? error) as { code?: string; constraint?: string };
  return code === "23503" && constraint?.endsWith("_family_id_families_id_fk") === true;
}

function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error: FastifyError | DomainError, request, reply) => {
    if (error instanceof DomainError) {
      const status = resolveHttpStatus(error);
      logSecurityEvent(request, error.code);
      // un 5xx de dominio (p. ej. proveedor de IA caído) es operativo: debe quedar en el log
      if (status >= 500) request.log.warn({ err: error }, error.message);
      if (error instanceof TooManyRequestsError) {
        reply.header("retry-after", error.details.retryAfterSeconds);
      }
      return reply.code(status).send({
        error: error.code,
        message: error.message,
        ...("details" in error && error.details !== undefined ? { details: error.details } : {}),
      });
    }

    if ("validation" in error && error.validation) {
      return reply.code(400).send({ error: "HTTP.INVALID_REQUEST_BODY", message: error.message });
    }

    if (isDeletedFamilyViolation(error)) {
      return reply
        .code(404)
        .send({ error: "FAMILY_ACCESS.FAMILY_NOT_FOUND", message: "La familia ya no existe" });
    }

    request.log.error(error);
    return reply
      .code(500)
      .send({ error: "INTERNAL.UNEXPECTED_ERROR", message: "Something went wrong" });
  });
}

export { registerErrorHandler };
