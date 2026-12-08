// tests/unit/contexts/ai-assistance/application/ai-usage-policy.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { AiUsagePolicy } from "../../../../../src/contexts/ai-assistance/application/services/ai-usage-policy.js";
import { AiUsageLimitExceededError } from "../../../../../src/contexts/ai-assistance/domain/errors/ai-usage-limit-exceeded.error.js";
import { InMemoryAiUsageRepository } from "../../../../../src/contexts/ai-assistance/infrastructure/persistence/in-memory-ai-usage.repository.js";

const userId = "22222222-2222-4222-8222-222222222222";

describe("AiUsagePolicy", () => {
  let policy: AiUsagePolicy;

  beforeEach(() => {
    policy = new AiUsagePolicy(new InMemoryAiUsageRepository(), {
      timeZone: "America/Santiago",
      dailyLimit: 2,
    });
  });

  test("la cuota se renueva a la medianoche de la zona configurada, no de UTC", async () => {
    // 14 de junio a las 22:00 en Santiago (UTC-4)
    const status = await policy.status(userId, new Date("2026-06-15T02:00:00.000Z"));

    assert.equal(status.resetsAt, "2026-06-15T04:00:00.000Z");
  });

  test("usa el desfase de verano cuando corresponde", async () => {
    // 10 de enero a las 09:00 en Santiago (UTC-3)
    const status = await policy.status(userId, new Date("2026-01-10T12:00:00.000Z"));

    assert.equal(status.resetsAt, "2026-01-11T03:00:00.000Z");
  });

  test("si la medianoche no existe por el cambio de hora, se renueva al primer instante del día", async () => {
    // El 6 de septiembre de 2026 Chile pasa de las 00:00 (UTC-4) a la 01:00 (UTC-3)
    const status = await policy.status(userId, new Date("2026-09-05T15:00:00.000Z"));

    assert.equal(status.resetsAt, "2026-09-06T04:00:00.000Z");
  });

  test("si el reloj se atrasa, se renueva a la medianoche del nuevo horario", async () => {
    // El 5 de abril de 2026 Chile vuelve de UTC-3 a UTC-4 a las 00:00
    const status = await policy.status(userId, new Date("2026-04-04T12:00:00.000Z"));

    assert.equal(status.resetsAt, "2026-04-05T04:00:00.000Z");
  });

  test("cuenta el uso del día local y rechaza al superar el límite con la renovación local", async () => {
    const now = new Date("2026-06-15T02:00:00.000Z");
    await policy.consume(userId, now);
    await policy.consume(userId, now);

    const status = await policy.status(userId, now);
    assert.deepEqual(
      { limit: status.limit, used: status.used, remaining: status.remaining },
      { limit: 2, used: 2, remaining: 0 },
    );
    await assert.rejects(
      () => policy.assertAvailable(userId, now),
      (error: unknown) =>
        error instanceof AiUsageLimitExceededError &&
        error.resetsAt.toISOString() === "2026-06-15T04:00:00.000Z",
    );
  });

  test("un nuevo día local reinicia la cuenta", async () => {
    await policy.consume(userId, new Date("2026-06-15T02:00:00.000Z"));

    const status = await policy.status(userId, new Date("2026-06-15T04:00:00.000Z"));

    assert.equal(status.used, 0);
  });
});
