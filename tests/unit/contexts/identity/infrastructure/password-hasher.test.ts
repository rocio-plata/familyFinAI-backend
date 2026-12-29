import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  hashPassword,
  verifyPassword,
} from "../../../../../src/contexts/identity/infrastructure/password-hasher.js";

describe("password-hasher", () => {
  it("verifyPassword retorna true para la contraseña correcta", async () => {
    const stored = await hashPassword("supersecreta");
    assert.ok(await verifyPassword("supersecreta", stored));
  });

  it("verifyPassword retorna false para una contraseña incorrecta", async () => {
    const stored = await hashPassword("supersecreta");
    assert.ok(!(await verifyPassword("otra-contraseña", stored)));
  });

  it("hashPassword genera un salt distinto en cada llamada", async () => {
    const a = await hashPassword("supersecreta");
    const b = await hashPassword("supersecreta");
    assert.notEqual(a, b);
  });

  it("no detiene al resto del servidor mientras calcula", async () => {
    let other = false;
    setImmediate(() => {
      other = true;
    });

    await hashPassword("supersecreta");

    assert.ok(other);
  });
});
