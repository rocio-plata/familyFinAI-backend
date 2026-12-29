import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CommonPasswordError,
  WeakPasswordError,
} from "../../../../../../src/contexts/identity/domain/errors/weak-password.error.js";
import { PasswordHash } from "../../../../../../src/contexts/identity/domain/value-objects/password-hash.js";

describe("PasswordHash", () => {
  it("fromPlainText delega el hasheo en la función recibida", async () => {
    const hash = await PasswordHash.fromPlainText(
      "supersecreta",
      async (plainText) => `hashed:${plainText}`,
    );
    assert.equal(hash.toString(), "hashed:supersecreta");
  });

  it("fromPlainText rechaza una contraseña más corta que el mínimo", async () => {
    await assert.rejects(
      () => PasswordHash.fromPlainText("corta12", async (plainText) => plainText),
      WeakPasswordError,
    );
  });

  it("fromPlainText rechaza una contraseña muy común, también con otras mayúsculas", async () => {
    for (const password of ["password123", "PassWord123", "12345678"]) {
      await assert.rejects(
        () => PasswordHash.fromPlainText(password, async (plainText) => plainText),
        CommonPasswordError,
      );
    }
  });

  it("fromStoredHash reconstruye sin volver a hashear", () => {
    const hash = PasswordHash.fromStoredHash("salt:digest");
    assert.equal(hash.toString(), "salt:digest");
  });

  it("equals() compara por valor", () => {
    const a = PasswordHash.fromStoredHash("salt:digest");
    const b = PasswordHash.fromStoredHash("salt:digest");
    const c = PasswordHash.fromStoredHash("otra:cosa");
    assert.ok(a.equals(b));
    assert.ok(!a.equals(c));
  });

  it("matches() delega la verificación en la función recibida", async () => {
    const hash = PasswordHash.fromStoredHash("salt:digest");
    const verifyOk = async (plainText: string, storedHash: string) =>
      plainText === "supersecreta" && storedHash === "salt:digest";

    assert.ok(await hash.matches("supersecreta", verifyOk));
    assert.ok(!(await hash.matches("otra-contraseña", verifyOk)));
  });
});
