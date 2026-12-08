// src/contexts/ai-assistance/application/services/ai-usage-policy.ts
import { AiUsageLimitExceededError } from "../../domain/errors/ai-usage-limit-exceeded.error.js";
import type { AiUsageRepository } from "../../domain/repositories/ai-usage.repository.js";

const AI_DAILY_LIMIT = Number(process.env.AI_DAILY_LIMIT ?? 30);
const AI_USAGE_TIMEZONE = process.env.AI_USAGE_TIMEZONE ?? "America/Santiago";

type AiUsagePolicyOptions = {
  /** Zona en la que se cuenta el día de uso y se calcula su renovación. */
  timeZone?: string;
  dailyLimit?: number;
};

class AiUsagePolicy {
  private readonly timeZone: string;
  private readonly dailyLimit: number;

  constructor(
    private readonly repository: AiUsageRepository,
    options: AiUsagePolicyOptions = {},
  ) {
    this.timeZone = options.timeZone ?? AI_USAGE_TIMEZONE;
    this.dailyLimit = options.dailyLimit ?? AI_DAILY_LIMIT;
  }

  async assertAvailable(userId: string, now = new Date()): Promise<void> {
    const day = this.dayOf(now);
    const used = await this.repository.countForUserOnDay(userId, day);
    if (used >= this.dailyLimit) {
      throw new AiUsageLimitExceededError(this.dailyLimit, used, this.nextDay(now));
    }
  }

  async consume(userId: string, now = new Date()): Promise<void> {
    await this.repository.increment(userId, this.dayOf(now));
  }

  async status(userId: string, now = new Date()) {
    const used = await this.repository.countForUserOnDay(userId, this.dayOf(now));
    return {
      limit: this.dailyLimit,
      used,
      remaining: Math.max(0, this.dailyLimit - used),
      resetsAt: this.nextDay(now).toISOString(),
    };
  }

  private dayOf(date: Date): string {
    return localDate(date, this.timeZone);
  }

  /** Primer instante del día local siguiente: cuando `dayOf` cambia y la cuota se renueva. */
  private nextDay(date: Date): Date {
    const [year = 0, month = 1, day = 1] = this.dayOf(date).split("-").map(Number);
    const nextDayUtcMidnight = Date.UTC(year, month - 1, day + 1);
    const target = new Date(nextDayUtcMidnight).toISOString().slice(0, 10);

    // La medianoche local es la medianoche UTC menos el desfase de la zona. Cerca de un cambio
    // de hora el desfase difiere entre ambos lados, así que se prueban los dos y se elige el
    // primero que ya cae en el día buscado (si la medianoche no existe, es la 01:00).
    const firstGuess = nextDayUtcMidnight - offsetOf(nextDayUtcMidnight, this.timeZone);
    const candidates = [firstGuess, nextDayUtcMidnight - offsetOf(firstGuess, this.timeZone)]
      .filter((instant) => localDate(new Date(instant), this.timeZone) === target)
      .sort((a, b) => a - b);
    return new Date(candidates[0] ?? firstGuess);
  }
}

function localDate(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

/** Milisegundos que la hora local de la zona va adelantada (o atrasada, negativo) respecto a UTC. */
function offsetOf(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instant));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((candidate) => candidate.type === type)?.value);
  const wallClockAsUtc = Date.UTC(
    part("year"),
    part("month") - 1,
    part("day"),
    part("hour"),
    part("minute"),
    part("second"),
  );
  return wallClockAsUtc - (instant - (instant % 1000));
}

export type { AiUsagePolicyOptions };
export { AI_DAILY_LIMIT, AI_USAGE_TIMEZONE, AiUsagePolicy };
