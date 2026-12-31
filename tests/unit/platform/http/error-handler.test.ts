// tests/unit/platform/http/error-handler.test.ts

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { DrizzleQueryError } from "drizzle-orm";
import { AIProviderUnavailableError } from "../../../../src/contexts/ai-assistance/domain/errors/ai-provider-unavailable.error.js";
import { buildApp } from "../../../../src/platform/app.js";
import { buildTestFamilyAccessDependencies } from "../../contexts/family-access/build-test-family-access-dependencies.js";
import { buildTestIdentityDependencies } from "../../contexts/identity/build-test-identity-dependencies.js";
import { FakeJwtService } from "../auth/doubles/fake-jwt-service.js";

describe("error handler — validación de schema de Fastify", () => {
  test("un error de validación de JSON Schema devuelve 400 con formato consistente", async () => {
    const app = buildApp({
      jwtService: new FakeJwtService(),
      identity: buildTestIdentityDependencies(),
      familyAccess: buildTestFamilyAccessDependencies(),
    });

    app.post(
      "/test-schema",
      {
        schema: {
          body: {
            type: "object",
            required: ["name"],
            properties: { name: { type: "string", minLength: 1 } },
          },
        },
      },
      async () => ({ ok: true }),
    );

    const response = await app.inject({
      method: "POST",
      url: "/test-schema",
      payload: { name: "" },
    });

    assert.equal(response.statusCode, 400);
    const body = JSON.parse(response.body);
    assert.equal(body.error, "HTTP.INVALID_REQUEST_BODY");
  });
});

describe("error handler — errores de dominio 5xx", () => {
  test("registra en el log un error de dominio que responde 5xx, con su causa", async () => {
    const app = buildApp({
      jwtService: new FakeJwtService(),
      identity: buildTestIdentityDependencies(),
      familyAccess: buildTestFamilyAccessDependencies(),
      logLevel: "silent",
    });
    const warnings: unknown[] = [];
    app.addHook("onRequest", async (request) => {
      request.log.warn = ((...args: unknown[]) => {
        warnings.push(args[0]);
      }) as typeof request.log.warn;
    });
    app.get("/test-provider", async () => {
      throw new AIProviderUnavailableError("Groq respondió 503");
    });

    const response = await app.inject({ method: "GET", url: "/test-provider" });

    assert.equal(response.statusCode, 503);
    assert.equal(JSON.parse(response.body).error, "AI_ASSISTANCE.PROVIDER_UNAVAILABLE");
    assert.equal(warnings.length, 1);
    const logged = warnings[0] as { err: AIProviderUnavailableError };
    assert.equal(logged.err.cause, "Groq respondió 503");
  });
});

describe("error handler — familia eliminada mientras se guardaba algo suyo", () => {
  async function respondTo(constraint: string) {
    const app = buildApp({
      jwtService: new FakeJwtService(),
      identity: buildTestIdentityDependencies(),
      familyAccess: buildTestFamilyAccessDependencies(),
      logLevel: "silent",
    });
    app.get("/test-foreign-key", async () => {
      const rejected = Object.assign(new Error("violates foreign key"), {
        code: "23503",
        constraint,
      });
      throw new DrizzleQueryError("insert into financial_items", [], rejected);
    });
    return app.inject({ method: "GET", url: "/test-foreign-key" });
  }

  test("la clave foránea de la familia responde 404", async () => {
    const response = await respondTo("financial_items_family_id_families_id_fk");

    assert.equal(response.statusCode, 404);
    assert.equal(JSON.parse(response.body).error, "FAMILY_ACCESS.FAMILY_NOT_FOUND");
  });

  test("las demás claves foráneas siguen siendo un error inesperado", async () => {
    const response = await respondTo("financial_items_category_id_categories_id_fk");

    assert.equal(response.statusCode, 500);
    assert.equal(JSON.parse(response.body).error, "INTERNAL.UNEXPECTED_ERROR");
  });
});
