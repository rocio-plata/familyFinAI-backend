// tests/unit/platform/auth/jwt.test.ts

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { SignJWT } from "jose";
import { UserId } from "../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { JwtService } from "../../../../src/platform/auth/jwt.js";

const secret = new TextEncoder().encode("secreto-de-prueba-".repeat(4));

describe("JwtService", () => {
  test("verifica el token que firma", async () => {
    const service = new JwtService(secret);
    const userId = UserId.generate();

    const payload = await service.verify(await service.sign(userId));

    assert.equal(payload.sub, userId.toString());
  });

  test("conserva la versión de sesión y admite tokens sin ella", async () => {
    const service = new JwtService(secret);
    const userId = UserId.generate();

    assert.equal((await service.verify(await service.sign(userId, { version: 3 }))).ver, 3);
    assert.equal((await service.verify(await service.sign(userId))).ver, undefined);
  });

  test("rechaza un token firmado con otro algoritmo aunque use el mismo secreto", async () => {
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "HS512" })
      .setSubject(UserId.generate().toString())
      .setExpirationTime("15m")
      .sign(secret);

    await assert.rejects(new JwtService(secret).verify(token));
  });
});
