// tests/unit/platform/auth/web-session.routes.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import type { FastifyInstance, LightMyRequestResponse } from "fastify";
import { buildApp } from "../../../../src/platform/app.js";
import { buildTestFamilyAccessDependencies } from "../../contexts/family-access/build-test-family-access-dependencies.js";
import { buildTestIdentityDependencies } from "../../contexts/identity/build-test-identity-dependencies.js";
import { FakeJwtService } from "./doubles/fake-jwt-service.js";

const WEB = { "x-familyfin-web": "1" };
const COOKIE = "__Host-ff_refresh";
const ACCOUNT = { email: "rocio@test.com", password: "supersecreta" };

function setCookie(response: LightMyRequestResponse): string {
  return String(response.headers["set-cookie"] ?? "");
}

function cookiePair(response: LightMyRequestResponse): string {
  return setCookie(response).split(";")[0] ?? "";
}

describe("rutas de sesión web", () => {
  let app: FastifyInstance;

  beforeEach(() => {
    app = buildApp({
      jwtService: new FakeJwtService(),
      identity: buildTestIdentityDependencies(),
      familyAccess: buildTestFamilyAccessDependencies(),
    });
  });

  function post(url: string, payload?: object, cookie?: string) {
    return app.inject({
      method: "POST",
      url,
      headers: { ...WEB, ...(cookie ? { cookie } : {}) },
      ...(payload ? { payload } : {}),
    });
  }

  function register(remember = true) {
    return post("/auth/web/register", { ...ACCOUNT, displayName: "Rocío", remember });
  }

  test("el registro deja la renovación en una cookie protegida y no en el cuerpo", async () => {
    const response = await register();

    assert.equal(response.statusCode, 201);
    const body = response.json();
    assert.ok(body.accessToken);
    assert.ok(body.defaultFamilyId);
    assert.equal(body.displayName, "Rocío");
    assert.equal(body.refreshToken, undefined);
    assert.equal(response.headers["cache-control"], "no-store");
    const cookie = setCookie(response);
    assert.ok(cookie.startsWith(`${COOKIE}=p.`));
    for (const attribute of [
      "Path=/",
      "HttpOnly",
      "Secure",
      "SameSite=Strict",
      "Max-Age=2592000",
    ]) {
      assert.ok(cookie.includes(attribute), attribute);
    }
    assert.ok(!cookie.includes("Domain="));
  });

  test("sin mantener la sesión, la cookie no caduca por fecha y sigue así al rotar", async () => {
    await register();
    const login = await post("/auth/web/login", { ...ACCOUNT, remember: false });

    assert.equal(login.statusCode, 200);
    assert.ok(setCookie(login).startsWith(`${COOKIE}=s.`));
    assert.ok(!setCookie(login).includes("Max-Age"));

    const refresh = await post("/auth/web/refresh", undefined, cookiePair(login));
    assert.equal(refresh.statusCode, 200);
    assert.ok(setCookie(refresh).startsWith(`${COOKIE}=s.`));
    assert.ok(!setCookie(refresh).includes("Max-Age"));
  });

  test("unas credenciales incorrectas no crean cookie", async () => {
    await register();

    const response = await post("/auth/web/login", {
      ...ACCOUNT,
      password: "otra-clave",
      remember: true,
    });

    assert.equal(response.statusCode, 401);
    assert.equal(response.json().error, "IDENTITY.INVALID_CREDENTIALS");
    assert.equal(response.headers["set-cookie"], undefined);
  });

  test("renueva con la cookie, la rota y devuelve el usuario", async () => {
    const registered = await register();

    const response = await post("/auth/web/refresh", undefined, cookiePair(registered));

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().userId, registered.json().userId);
    assert.ok(response.json().accessToken);
    assert.equal(response.json().refreshToken, undefined);
    assert.notEqual(cookiePair(response), cookiePair(registered));
  });

  test("sin cookie responde que la sesión no es válida", async () => {
    const response = await post("/auth/web/refresh", undefined, "otra=1");

    assert.equal(response.statusCode, 401);
    assert.equal(response.json().error, "AUTH.INVALID_REFRESH_TOKEN");
  });

  test("al reutilizar una cookie rotada avisa del posible robo y la borra", async () => {
    const registered = await register();
    await post("/auth/web/refresh", undefined, cookiePair(registered));

    const response = await post("/auth/web/refresh", undefined, cookiePair(registered));

    assert.equal(response.statusCode, 401);
    assert.equal(response.json().error, "AUTH.POSSIBLE_TOKEN_THEFT");
    assert.ok(setCookie(response).startsWith(`${COOKIE}=;`));
    assert.ok(setCookie(response).includes("Max-Age=0"));
  });

  test("cerrar sesión borra la cookie y solo esa sesión", async () => {
    const web = await register();
    const mobile = await app.inject({ method: "POST", url: "/auth/login", payload: ACCOUNT });

    const logout = await post("/auth/web/logout", undefined, cookiePair(web));

    assert.equal(logout.statusCode, 204);
    assert.ok(setCookie(logout).includes("Max-Age=0"));
    const webRefresh = await post("/auth/web/refresh", undefined, cookiePair(web));
    assert.equal(webRefresh.json().error, "AUTH.INVALID_REFRESH_TOKEN");
    const mobileRefresh = await app.inject({
      method: "POST",
      url: "/auth/refresh",
      payload: { refreshToken: mobile.json().refreshToken },
    });
    assert.equal(mobileRefresh.statusCode, 200);
  });

  test("cerrar sesión sin cookie también responde 204", async () => {
    assert.equal((await post("/auth/web/logout")).statusCode, 204);
  });

  for (const url of ["register", "login", "refresh", "logout"]) {
    test(`${url} rechaza peticiones sin la cabecera de la web`, async () => {
      const response = await app.inject({ method: "POST", url: `/auth/web/${url}`, payload: {} });

      assert.equal(response.statusCode, 403);
      assert.equal(response.json().error, "AUTH.WEB_CLIENT_REQUIRED");
    });
  }

  test("exige indicar si se mantiene la sesión", async () => {
    const response = await post("/auth/web/login", ACCOUNT);

    assert.equal(response.statusCode, 400);
  });
});
