// tests/unit/platform/http/rate-limits.test.ts

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test } from "node:test";
import { buildApp } from "../../../../src/platform/app.js";
import { clientKey } from "../../../../src/platform/http/client-ip.js";
import { DEFAULT_RATE_LIMITS, type RateLimits } from "../../../../src/platform/http/rate-limits.js";
import { buildTestFamilyAccessDependencies } from "../../contexts/family-access/build-test-family-access-dependencies.js";
import { buildTestIdentityDependencies } from "../../contexts/identity/build-test-identity-dependencies.js";
import { FakeJwtService } from "../auth/doubles/fake-jwt-service.js";

const EMAIL = "ana@example.com";
const PASSWORD = "clave-de-prueba-1";
const MINUTES = 60_000;

let verifications = 0;

function buildLimitedApp(rateLimits: RateLimits = DEFAULT_RATE_LIMITS) {
  const identity = buildTestIdentityDependencies();
  const verify = identity.verifyPassword;
  return buildApp({
    jwtService: new FakeJwtService(),
    identity: {
      ...identity,
      verifyPassword: (plain, hash) => {
        verifications += 1;
        return verify(plain, hash);
      },
    },
    familyAccess: buildTestFamilyAccessDependencies(),
    rateLimits,
    logLevel: "silent",
  });
}

type App = ReturnType<typeof buildLimitedApp>;

function from(ip: string) {
  return { "cf-connecting-ip": ip };
}

function register(app: App, email: string, ip = "203.0.113.1", url = "/auth/register") {
  return app.inject({
    method: "POST",
    url,
    headers: { ...from(ip), "x-familyfin-web": "1" },
    payload: { email, password: PASSWORD, displayName: "Ana", remember: true },
  });
}

function login(app: App, password: string, ip = "203.0.113.1", url = "/auth/login") {
  return app.inject({
    method: "POST",
    url,
    headers: { ...from(ip), "x-familyfin-web": "1" },
    payload: { email: EMAIL, password, remember: true },
  });
}

async function failLogins(app: App, times: number, ip?: string) {
  for (let i = 0; i < times; i += 1) {
    assert.equal((await login(app, "incorrecta", ip)).statusCode, 401);
  }
}

describe("límite de accesos fallidos", () => {
  let app: App;

  beforeEach(async () => {
    mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-29T12:00:00Z") });
    app = buildLimitedApp();
    await register(app, EMAIL);
    verifications = 0;
  });

  afterEach(() => mock.timers.reset());

  test("tras 5 fallos rechaza con 429 y Retry-After sin comprobar la contraseña", async () => {
    await failLogins(app, 5);

    const response = await login(app, PASSWORD);

    assert.equal(response.statusCode, 429);
    assert.equal(response.json().error, "HTTP.TOO_MANY_REQUESTS");
    assert.equal(response.headers["retry-after"], "900");
    assert.equal(verifications, 5);
  });

  test("los intentos simultáneos tampoco superan el límite", async () => {
    const responses = await Promise.all(Array.from({ length: 12 }, () => login(app, "incorrecta")));

    assert.equal(responses.filter((r) => r.statusCode === 401).length, 5);
    assert.equal(responses.filter((r) => r.statusCode === 429).length, 7);
  });

  test("la web y la app comparten el contador", async () => {
    await failLogins(app, 5);

    const response = await login(app, PASSWORD, undefined, "/auth/web/login");

    assert.equal(response.statusCode, 429);
  });

  test("no bloquea a la misma cuenta desde otro origen", async () => {
    await failLogins(app, 5);

    assert.equal((await login(app, PASSWORD, "198.51.100.9")).statusCode, 200);
  });

  test("pasados 15 minutos se puede entrar", async () => {
    await failLogins(app, 5);

    mock.timers.tick(15 * MINUTES + 1);

    assert.equal((await login(app, PASSWORD)).statusCode, 200);
  });

  test("un acceso correcto reinicia el contador", async () => {
    await failLogins(app, 4);
    assert.equal((await login(app, PASSWORD)).statusCode, 200);

    await failLogins(app, 5);
  });

  test("limita los fallos al cambiar la contraseña", async () => {
    const token = (await login(app, PASSWORD)).json().accessToken;
    const change = (currentPassword: string) =>
      app.inject({
        method: "PATCH",
        url: "/me/password",
        headers: { ...from("203.0.113.1"), authorization: `Bearer ${token}` },
        payload: { currentPassword, newPassword: "otra-clave-larga-2" },
      });

    for (let i = 0; i < 5; i += 1) {
      assert.equal((await change("incorrecta")).statusCode, 401);
    }

    assert.equal((await change(PASSWORD)).statusCode, 429);
  });
});

describe("límite de fallos totales por origen", () => {
  let app: App;

  const attempt = (email: string, password: string, ip = "203.0.113.1") =>
    app.inject({
      method: "POST",
      url: "/auth/login",
      headers: from(ip),
      payload: { email, password },
    });

  // una misma contraseña contra muchos correos distintos
  async function spray(times: number) {
    for (let i = 0; i < times; i += 1) {
      assert.equal((await attempt(`otro${i}@example.com`, "incorrecta")).statusCode, 401);
    }
  }

  beforeEach(async () => {
    mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-29T12:00:00Z") });
    app = buildLimitedApp();
    await register(app, EMAIL);
  });

  afterEach(() => mock.timers.reset());

  test("tras 30 fallos entre varios correos bloquea ese origen, no otros", async () => {
    await spray(30);

    assert.equal((await attempt(EMAIL, PASSWORD)).statusCode, 429);
    assert.equal((await attempt(EMAIL, PASSWORD, "198.51.100.9")).statusCode, 200);

    mock.timers.tick(15 * MINUTES + 1);
    assert.equal((await attempt(EMAIL, PASSWORD)).statusCode, 200);
  });

  test("acertar no reinicia el total del origen", async () => {
    await spray(29);
    assert.equal((await attempt(EMAIL, PASSWORD)).statusCode, 200);
    assert.equal((await attempt("ultimo@example.com", "incorrecta")).statusCode, 401);

    assert.equal((await attempt(EMAIL, PASSWORD)).statusCode, 429);
  });

  test("los rechazos por el límite de una cuenta no suman al total del origen", async () => {
    await failLogins(app, 5);
    for (let i = 0; i < 40; i += 1) {
      assert.equal((await attempt(EMAIL, "incorrecta")).statusCode, 429);
    }

    await spray(25);
  });
});

describe("límite de registros", () => {
  test("admite 5 por hora y origen, sumando app y web", async () => {
    const app = buildLimitedApp();
    for (let i = 0; i < 5; i += 1) {
      const url = i % 2 ? "/auth/web/register" : "/auth/register";
      assert.equal((await register(app, `u${i}@example.com`, "203.0.113.1", url)).statusCode, 201);
    }

    const blocked = await register(app, "u5@example.com");
    const other = await register(app, "u6@example.com", "198.51.100.9");

    assert.equal(blocked.statusCode, 429);
    assert.equal(blocked.headers["retry-after"], "3600");
    assert.equal(other.statusCode, 201);
  });
});

describe("límite general", () => {
  const limits = { ...DEFAULT_RATE_LIMITS, general: { max: 3, windowMs: MINUTES } };
  const get = (app: App, url: string, ip = "203.0.113.1") =>
    app.inject({ method: "GET", url, headers: from(ip) });

  test("rechaza al superar el máximo por origen, también en rutas inexistentes", async () => {
    const app = buildLimitedApp(limits);

    assert.equal((await get(app, "/health")).statusCode, 200);
    assert.equal((await get(app, "/no-existe")).statusCode, 404);
    assert.equal((await get(app, "/health")).statusCode, 200);
    const blocked = await get(app, "/health");

    assert.equal(blocked.statusCode, 429);
    assert.equal(blocked.json().error, "HTTP.TOO_MANY_REQUESTS");
    assert.ok(Number(blocked.headers["retry-after"]) > 0);
    assert.equal((await get(app, "/no-existe")).statusCode, 429);
    assert.equal((await get(app, "/health", "198.51.100.9")).statusCode, 200);
  });

  test("usa 300 peticiones por minuto por defecto", () => {
    assert.deepEqual(DEFAULT_RATE_LIMITS.general, { max: 300, windowMs: MINUTES });
  });
});

describe("clientKey", () => {
  test("usa cf-connecting-ip y, si falta, la conexión", () => {
    assert.equal(clientKey({ "cf-connecting-ip": "203.0.113.1" }, "127.0.0.1"), "203.0.113.1");
    assert.equal(clientKey({ "x-forwarded-for": "198.51.100.1" }, "127.0.0.1"), "127.0.0.1");
  });

  test("agrupa las direcciones IPv6 de una misma red /64", () => {
    const key = (ip: string) => clientKey({ "cf-connecting-ip": ip }, "127.0.0.1");

    assert.equal(key("2001:db8:1:2:aaaa::1"), key("2001:0db8:0001:0002:ffff:ffff:ffff:ffff"));
    assert.notEqual(key("2001:db8:1:2::1"), key("2001:db8:1:3::1"));
    assert.equal(key("2001:db8::1"), key("2001:db8:0:0:9::"));
  });
});
