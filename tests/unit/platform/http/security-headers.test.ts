// tests/unit/platform/http/security-headers.test.ts

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { buildApp } from "../../../../src/platform/app.js";
import { DEFAULT_RATE_LIMITS } from "../../../../src/platform/http/rate-limits.js";
import { buildTestFamilyAccessDependencies } from "../../contexts/family-access/build-test-family-access-dependencies.js";
import { buildTestIdentityDependencies } from "../../contexts/identity/build-test-identity-dependencies.js";
import { FakeJwtService } from "../auth/doubles/fake-jwt-service.js";

function app(general = DEFAULT_RATE_LIMITS.general) {
  return buildApp({
    jwtService: new FakeJwtService(),
    identity: buildTestIdentityDependencies(),
    familyAccess: buildTestFamilyAccessDependencies(),
    logLevel: "silent",
    rateLimits: { ...DEFAULT_RATE_LIMITS, general },
  });
}

function assertSecurityHeaders(headers: Record<string, unknown>) {
  assert.equal(headers["strict-transport-security"], "max-age=31536000");
  assert.equal(headers["x-content-type-options"], "nosniff");
  assert.equal(
    headers["content-security-policy"],
    "default-src 'none'; frame-ancestors 'none'; sandbox",
  );
}

describe("cabeceras de seguridad", () => {
  test("acompañan a una respuesta correcta", async () => {
    const response = await app().inject({ method: "GET", url: "/health" });

    assert.equal(response.statusCode, 200);
    assertSecurityHeaders(response.headers);
  });

  test("acompañan a los errores y a las rutas que no existen", async () => {
    const server = app();
    const unauthorized = await server.inject({ method: "GET", url: "/me/profile" });
    const missing = await server.inject({ method: "GET", url: "/no-existe" });

    assert.equal(unauthorized.statusCode, 401);
    assertSecurityHeaders(unauthorized.headers);
    assert.equal(missing.statusCode, 404);
    assertSecurityHeaders(missing.headers);
  });

  test("acompañan a una petición rechazada por el límite", async () => {
    const server = app({ max: 1, windowMs: 60_000 });
    await server.inject({ method: "GET", url: "/health" });
    const limited = await server.inject({ method: "GET", url: "/health" });

    assert.equal(limited.statusCode, 429);
    assertSecurityHeaders(limited.headers);
  });
});
