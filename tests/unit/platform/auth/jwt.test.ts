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

  test("rechaza un token firmado con otro algoritmo aunque use el mismo secreto", async () => {
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "HS512" })
      .setSubject(UserId.generate().toString())
      .setExpirationTime("15m")
      .sign(secret);

    await assert.rejects(new JwtService(secret).verify(token));
  });
});
