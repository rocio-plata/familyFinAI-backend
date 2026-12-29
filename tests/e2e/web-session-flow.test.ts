// tests/e2e/web-session-flow.test.ts
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, test } from "node:test";
import { buildE2eApp } from "./build-e2e-app.js";

const skip = process.env.DATABASE_URL ? false : "requiere DATABASE_URL";
const headers = { "x-familyfin-web": "1" };

describe("sesión web de extremo a extremo", () => {
  test("cerrar sesión en la web no cierra la sesión de la app", { skip }, async () => {
    const app = buildE2eApp();
    const account = { email: `web-${randomUUID()}@test.com`, password: "supersecreta" };
    const web = await app.inject({
      method: "POST",
      url: "/auth/web/register",
      headers,
      payload: { ...account, displayName: "Web", remember: true },
    });
    assert.equal(web.statusCode, 201);
    const mobile = await app.inject({ method: "POST", url: "/auth/login", payload: account });
    const cookie = String(web.headers["set-cookie"]).split(";")[0] ?? "";

    const logout = await app.inject({
      method: "POST",
      url: "/auth/web/logout",
      headers: { ...headers, cookie },
    });
    assert.equal(logout.statusCode, 204);

    const webRefresh = await app.inject({
      method: "POST",
      url: "/auth/web/refresh",
      headers: { ...headers, cookie },
    });
    assert.equal(webRefresh.statusCode, 401);
    const mobileRefresh = await app.inject({
      method: "POST",
      url: "/auth/refresh",
      payload: { refreshToken: mobile.json().refreshToken },
    });
    assert.equal(mobileRefresh.statusCode, 200);
  });
});
