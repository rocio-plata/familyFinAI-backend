// tests/unit/platform/auth/session-revocation.routes.test.ts

import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import type { FastifyInstance, LightMyRequestResponse } from "fastify";
import { buildApp } from "../../../../src/platform/app.js";
import { buildTestFamilyAccessDependencies } from "../../contexts/family-access/build-test-family-access-dependencies.js";
import { buildTestIdentityDependencies } from "../../contexts/identity/build-test-identity-dependencies.js";
import { FakeJwtService } from "./doubles/fake-jwt-service.js";

const WEB = { "x-familyfin-web": "1" };
const ACCOUNT = { email: "rocio@test.com", password: "supersecreta" };

function cookiePair(response: LightMyRequestResponse): string {
  return String(response.headers["set-cookie"] ?? "").split(";")[0] ?? "";
}

describe("cierre efectivo de sesiones", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = buildApp({
      jwtService: new FakeJwtService(),
      identity: buildTestIdentityDependencies(),
      familyAccess: buildTestFamilyAccessDependencies(),
      logLevel: "silent",
    });
    await app.inject({
      method: "POST",
      url: "/auth/register",
      payload: { ...ACCOUNT, displayName: "Rocío" },
    });
  });

  const login = async () =>
    (await app.inject({ method: "POST", url: "/auth/login", payload: ACCOUNT })).json();

  const web = (url: string, payload?: object, cookie?: string) =>
    app.inject({
      method: "POST",
      url,
      headers: { ...WEB, ...(cookie ? { cookie } : {}) },
      ...(payload ? { payload } : {}),
    });

  const webLogin = (cookie?: string, password = ACCOUNT.password) =>
    web("/auth/web/login", { ...ACCOUNT, password, remember: true }, cookie);

  const profile = (accessToken: string) =>
    app.inject({
      method: "GET",
      url: "/me/profile",
      headers: { authorization: `Bearer ${accessToken}` },
    });

  const refresh = (refreshToken: string) =>
    app.inject({ method: "POST", url: "/auth/refresh", payload: { refreshToken } });

  test("tras cerrar sesión, el token de acceso anterior deja de valer", async () => {
    const { accessToken } = await login();
    await app.inject({
      method: "POST",
      url: "/auth/logout",
      headers: { authorization: `Bearer ${accessToken}` },
    });

    const response = await profile(accessToken);

    assert.equal(response.statusCode, 401);
    assert.equal(response.json().error, "AUTH.INVALID_TOKEN");
    assert.equal((await profile((await login()).accessToken)).statusCode, 200);
  });

  test("tras cerrar sesión en la web, otro dispositivo renueva y sigue funcionando", async () => {
    const phone = await login();
    const browser = await webLogin();

    await web("/auth/web/logout", undefined, cookiePair(browser));

    assert.equal((await profile(browser.json().accessToken)).statusCode, 401);
    assert.equal((await profile(phone.accessToken)).statusCode, 401);
    const renewed = (await refresh(phone.refreshToken)).json();
    assert.equal((await profile(renewed.accessToken)).statusCode, 200);
  });

  test("un posible robo de sesión también invalida los tokens de acceso", async () => {
    const { refreshToken } = await login();
    const rotated = (await refresh(refreshToken)).json();

    await refresh(refreshToken);

    assert.equal((await profile(rotated.accessToken)).statusCode, 401);
  });

  test("entrar de nuevo en la web cierra la sesión anterior del navegador", async () => {
    const first = await webLogin();

    const second = await webLogin(cookiePair(first));

    assert.equal((await profile(second.json().accessToken)).statusCode, 200);
    assert.equal((await profile(first.json().accessToken)).statusCode, 401);
    const oldRefresh = await web("/auth/web/refresh", undefined, cookiePair(first));
    assert.equal(oldRefresh.statusCode, 401);
    assert.equal(oldRefresh.json().error, "AUTH.INVALID_REFRESH_TOKEN");
  });

  test("registrarse en un navegador con sesión también la cierra", async () => {
    const first = await webLogin();

    const registered = await web(
      "/auth/web/register",
      { email: "otra@test.com", password: "supersecreta", displayName: "Otra", remember: true },
      cookiePair(first),
    );

    assert.equal((await profile(registered.json().accessToken)).statusCode, 200);
    const oldRefresh = await web("/auth/web/refresh", undefined, cookiePair(first));
    assert.equal(oldRefresh.statusCode, 401);
  });

  test("una contraseña incorrecta no toca la sesión anterior", async () => {
    const first = await webLogin();

    await webLogin(cookiePair(first), "otra-clave");

    assert.equal((await profile(first.json().accessToken)).statusCode, 200);
  });

  test("un token de una sesión cerrada a propósito no cierra las sesiones nuevas", async () => {
    const phone = await login();
    await app.inject({
      method: "POST",
      url: "/auth/logout",
      headers: { authorization: `Bearer ${(await login()).accessToken}` },
    });
    const fresh = await login();

    const old = await refresh(phone.refreshToken);

    assert.equal(old.statusCode, 401);
    assert.equal(old.json().error, "AUTH.INVALID_REFRESH_TOKEN");
    assert.equal((await profile(fresh.accessToken)).statusCode, 200);
    assert.equal((await refresh(fresh.refreshToken)).statusCode, 200);
  });
});
