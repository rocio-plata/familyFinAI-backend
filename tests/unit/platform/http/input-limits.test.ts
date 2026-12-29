// tests/unit/platform/http/input-limits.test.ts

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { buildApp } from "../../../../src/platform/app.js";
import { withInputLimits } from "../../../../src/platform/http/input-limits.js";
import { buildTestFamilyAccessDependencies } from "../../contexts/family-access/build-test-family-access-dependencies.js";
import { buildTestIdentityDependencies } from "../../contexts/identity/build-test-identity-dependencies.js";
import { FakeJwtService } from "../auth/doubles/fake-jwt-service.js";

function app() {
  return buildApp({
    jwtService: new FakeJwtService(),
    identity: buildTestIdentityDependencies(),
    familyAccess: buildTestFamilyAccessDependencies(),
    logLevel: "silent",
  });
}

function email(length: number) {
  return `${"a".repeat(length - "@example.com".length)}@example.com`;
}

const register = (payload: Record<string, unknown>) =>
  app().inject({
    method: "POST",
    url: "/auth/register",
    payload: {
      email: "ana@example.com",
      password: "clave-de-prueba-1",
      displayName: "A",
      ...payload,
    },
  });

describe("longitudes máximas", () => {
  test("rechaza un correo de más de 255 caracteres", async () => {
    const response = await register({ email: email(256) });

    assert.equal(response.statusCode, 400);
    assert.equal(response.json().error, "HTTP.INVALID_REQUEST_BODY");
  });

  test("admite una contraseña nueva de 128 y rechaza una de 129", async () => {
    assert.equal((await register({ password: "x7".repeat(64) })).statusCode, 201);
    assert.equal((await register({ password: `${"x7".repeat(64)}y` })).statusCode, 400);
  });

  test("al entrar admite hasta 1024, por las contraseñas que ya existen", async () => {
    const login = (length: number) =>
      app().inject({
        method: "POST",
        url: "/auth/login",
        payload: { email: "ana@example.com", password: "a".repeat(length) },
      });

    assert.equal((await login(1024)).statusCode, 401);
    assert.equal((await login(1025)).statusCode, 400);
  });

  test("limita cualquier otro texto que no declare longitud", async () => {
    assert.equal((await register({ displayName: "a".repeat(1001) })).statusCode, 400);
  });

  test("respeta un máximo ya declarado y no toca el esquema original", () => {
    const shared = { type: "string" };
    const schema = {
      body: {
        type: "object",
        properties: {
          rawText: { type: "string", maxLength: 500 },
          note: { type: ["string", "null"] },
          tags: { type: "array", items: shared },
        },
      },
    };

    const limited = withInputLimits("POST /x", schema) as typeof schema;
    const { rawText, note, tags } = limited.body.properties;

    assert.equal(rawText.maxLength, 500);
    assert.equal((note as { maxLength?: number }).maxLength, 1000);
    assert.equal((tags.items as { maxLength?: number }).maxLength, 1000);
    assert.deepEqual(shared, { type: "string" });
  });
});
