// tests/unit/platform/http/origin-probe.test.ts
// TEMPORAL (T-05 de seguridad): se elimina junto con origin-probe.ts.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { readOrigin } from "../../../../src/platform/http/origin-probe.js";

describe("readOrigin", () => {
  test("no registra nada en una petición sin la marca de prueba", () => {
    assert.equal(readOrigin({ "x-forwarded-for": "203.0.113.7" }, "10.0.0.1"), null);
  });

  test("con la marca devuelve solo los datos de origen", () => {
    const origin = readOrigin(
      {
        "x-ff-origin-probe": "1",
        "x-forwarded-for": "203.0.113.7, 10.0.0.2",
        "cf-connecting-ip": "203.0.113.7",
        authorization: "Bearer secreto",
        cookie: "sesion=secreta",
      },
      "10.0.0.1",
    );

    assert.deepEqual(origin, {
      socket: "10.0.0.1",
      xForwardedFor: "203.0.113.7, 10.0.0.2",
      cfConnectingIp: "203.0.113.7",
      trueClientIp: undefined,
    });
  });
});
