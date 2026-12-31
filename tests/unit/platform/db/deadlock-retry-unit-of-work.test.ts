// tests/unit/platform/db/deadlock-retry-unit-of-work.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { DrizzleQueryError } from "drizzle-orm";
import {
  DeadlockRetryUnitOfWork,
  DirectUnitOfWork,
} from "../../../../src/platform/db/unit-of-work.js";

describe("DeadlockRetryUnitOfWork", () => {
  const unitOfWork = new DeadlockRetryUnitOfWork(new DirectUnitOfWork());
  const deadlock = () =>
    new DrizzleQueryError(
      "delete from categories",
      [],
      Object.assign(new Error("deadlock detected"), { code: "40P01" }),
    );

  test("repite la transacción que PostgreSQL canceló por un interbloqueo", async () => {
    let attempts = 0;
    const result = await unitOfWork.run(async () => {
      attempts += 1;
      if (attempts < 3) throw deadlock();
      return "hecho";
    });

    assert.equal(result, "hecho");
    assert.equal(attempts, 3);
  });

  test("se rinde al tercer intento", async () => {
    let attempts = 0;
    const run = unitOfWork.run(async () => {
      attempts += 1;
      throw deadlock();
    });

    await assert.rejects(run, DrizzleQueryError);
    assert.equal(attempts, 3);
  });

  test("no repite ante otro error", async () => {
    let attempts = 0;
    const run = unitOfWork.run(async () => {
      attempts += 1;
      throw new Error("otro fallo");
    });

    await assert.rejects(run, /otro fallo/);
    assert.equal(attempts, 1);
  });
});
