// src/platform/http/input-limits.ts

import type { FastifyInstance } from "fastify";

// topes de protección; las reglas de negocio, más estrictas, siguen en el dominio
const DEFAULT_MAX_LENGTH = 1000;
const NEW_PASSWORD_MAX_LENGTH = 128;
const FIELD_MAX_LENGTHS: Record<string, number> = {
  email: 255,
  // al entrar o confirmar la actual es holgado: puede haber contraseñas largas ya creadas
  password: 1024,
  currentPassword: 1024,
  newPassword: NEW_PASSWORD_MAX_LENGTH,
};
const NEW_PASSWORD_ROUTES = ["POST /auth/register", "POST /auth/web/register"];

type Schema = Record<string, unknown>;

function maxLengthFor(route: string, field: string): number {
  if (field === "password" && NEW_PASSWORD_ROUTES.includes(route)) return NEW_PASSWORD_MAX_LENGTH;
  return FIELD_MAX_LENGTHS[field] ?? DEFAULT_MAX_LENGTH;
}

function isString(type: unknown): boolean {
  return type === "string" || (Array.isArray(type) && type.includes("string"));
}

// devuelve una copia: varios esquemas comparten el mismo objeto entre campos distintos
function limit(route: string, field: string, schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map((item) => limit(route, field, item));
  if (typeof schema !== "object" || schema === null) return schema;

  const copy: Schema = { ...(schema as Schema) };
  if (isString(copy.type) && copy.maxLength === undefined && !copy.enum && !copy.const) {
    copy.maxLength = maxLengthFor(route, field);
  }
  if (typeof copy.properties === "object" && copy.properties !== null) {
    copy.properties = Object.fromEntries(
      Object.entries(copy.properties).map(([name, child]) => [name, limit(route, name, child)]),
    );
  }
  for (const key of ["items", "anyOf", "oneOf", "allOf"]) {
    if (copy[key] !== undefined) copy[key] = limit(route, field, copy[key]);
  }
  return copy;
}

function withInputLimits(route: string, schema: object): object {
  const result: Schema = { ...(schema as Schema) };
  for (const part of ["body", "querystring", "params"]) {
    if (result[part] !== undefined) result[part] = limit(route, "", result[part]);
  }
  return result;
}

// debe llamarse antes de declarar las rutas
function registerInputLimits(app: FastifyInstance): void {
  app.addHook("onRoute", (route) => {
    if (route.schema) route.schema = withInputLimits(`${route.method} ${route.url}`, route.schema);
  });
}

export { registerInputLimits, withInputLimits };
