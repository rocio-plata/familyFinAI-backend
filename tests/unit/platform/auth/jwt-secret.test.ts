// tests/unit/platform/auth/jwt-secret.test.ts

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { requireJwtSecret } from "../../../../src/platform/auth/jwt-secret.js";

describe("requireJwtSecret", () => {
  test("acepta un secreto propio de 32 caracteres", () => {
    const secret = "a".repeat(32);

    assert.equal(requireJwtSecret({ JWT_SECRET: secret }), secret);
  });

  test("rechaza que falte el secreto", () => {
    assert.throws(() => requireJwtSecret({}), /JWT_SECRET/);
  });

  test("rechaza un secreto de menos de 32 caracteres", () => {
    assert.throws(() => requireJwtSecret({ JWT_SECRET: "a".repeat(31) }), /32 caracteres/);
  });

  test("rechaza los secretos de ejemplo que tuvo el repositorio", () => {
    for (const example of ["dev-only-insecure-secret", "dev-secret-change-me"]) {
      assert.throws(() => requireJwtSecret({ JWT_SECRET: example }), /JWT_SECRET/);
    }
  });

  test("el error no incluye el valor recibido", () => {
    assert.throws(
      () => requireJwtSecret({ JWT_SECRET: "valor-corto" }),
      (error: Error) => !error.message.includes("valor-corto"),
    );
  });
});
