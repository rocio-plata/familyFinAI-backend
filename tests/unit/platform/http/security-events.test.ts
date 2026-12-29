// tests/unit/platform/http/security-events.test.ts

import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { buildApp } from "../../../../src/platform/app.js";
import { InvalidRefreshTokenError } from "../../../../src/platform/auth/errors/invalid-refresh-token.error.js";
import { DEFAULT_RATE_LIMITS } from "../../../../src/platform/http/rate-limits.js";
import { buildTestFamilyAccessDependencies } from "../../contexts/family-access/build-test-family-access-dependencies.js";
import { buildTestIdentityDependencies } from "../../contexts/identity/build-test-identity-dependencies.js";
import { FakeJwtService } from "../auth/doubles/fake-jwt-service.js";

const EMAIL = "ana@example.com";
const PASSWORD = "clave-de-prueba-1";
const headers = { "cf-connecting-ip": "203.0.113.1" };

let lines: string[] = [];

function buildLoggedApp() {
  return buildApp({
    jwtService: new FakeJwtService(),
    identity: buildTestIdentityDependencies(),
    familyAccess: buildTestFamilyAccessDependencies(),
    rateLimits: DEFAULT_RATE_LIMITS,
    logLevel: "info",
    logStream: { write: (line: string) => void lines.push(line) },
  });
}

function events() {
  return lines.map((line) => JSON.parse(line)).filter((entry) => entry.securityEvent);
}

describe("registro de incidentes de seguridad", () => {
  let app: ReturnType<typeof buildLoggedApp>;
  const login = (email: string, password: string) =>
    app.inject({ method: "POST", url: "/auth/login", headers, payload: { email, password } });

  beforeEach(() => {
    lines = [];
    app = buildLoggedApp();
  });

  test("anota un acceso fallido con su origen y sin el correo ni la contraseña", async () => {
    await login(EMAIL, "secreta-incorrecta");

    const [event] = events();
    assert.equal(event.securityEvent, "failed-password");
    assert.equal(event.origin, "203.0.113.1");
    assert.match(event.account, /^[0-9a-f]{16}$/);
    assert.ok(!JSON.stringify(event).includes(EMAIL));
    assert.ok(!lines.join("").includes("secreta-incorrecta"));
  });

  test("la misma cuenta tiene la misma huella, escrita de cualquier forma", async () => {
    await login(EMAIL, "incorrecta");
    await login("ANA@Example.com", "incorrecta");
    await login("otra@example.com", "incorrecta");

    const [first, second, third] = events().map((event) => event.account);
    assert.equal(first, second);
    assert.notEqual(first, third);
  });

  test("anota que se superó un límite", async () => {
    for (let i = 0; i < 6; i += 1) await login(EMAIL, "incorrecta");

    assert.equal(events().at(-1).securityEvent, "rate-limited");
  });

  test("anota un posible robo de sesión", async () => {
    const registered = await app.inject({
      method: "POST",
      url: "/auth/register",
      headers,
      payload: { email: EMAIL, password: PASSWORD, displayName: "Ana" },
    });
    const { refreshToken } = registered.json();
    const refresh = () =>
      app.inject({ method: "POST", url: "/auth/refresh", headers, payload: { refreshToken } });

    await refresh();
    await refresh();

    assert.deepEqual(
      events().map((event) => event.securityEvent),
      ["token-theft"],
    );
    assert.ok(!JSON.stringify(events()).includes(refreshToken));
  });

  test("no anota como incidente un error corriente", async () => {
    app.get("/prueba-error-corriente", async () => {
      throw new InvalidRefreshTokenError();
    });

    await app.inject({ method: "GET", url: "/prueba-error-corriente", headers });

    assert.equal(events().length, 0);
  });
});
