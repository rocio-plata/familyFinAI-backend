// src/platform/http/attempt-limiter.ts

import { TooManyRequestsError } from "./errors/too-many-requests.error.js";

type Limit = { max: number; windowMs: number };

// contador en memoria: se reinicia con el servidor y no se comparte entre instancias
class AttemptLimiter {
  private readonly entries = new Map<string, { count: number; resetsAt: number }>();
  private nextSweepAt = 0;

  constructor(private readonly limit: Limit) {}

  // se cuenta antes de atender la petición, para que las simultáneas no superen el límite
  take(key: string): void {
    const now = Date.now();
    this.sweep(now);
    const entry = this.entries.get(key);

    if (!entry || entry.resetsAt <= now) {
      this.entries.set(key, { count: 1, resetsAt: now + this.limit.windowMs });
      return;
    }
    if (entry.count >= this.limit.max) throw new TooManyRequestsError(entry.resetsAt - now);
    entry.count += 1;
  }

  refund(key: string): void {
    const entry = this.entries.get(key);
    if (entry && entry.count > 0) entry.count -= 1;
  }

  clear(key: string): void {
    this.entries.delete(key);
  }

  private sweep(now: number): void {
    if (now < this.nextSweepAt) return;
    for (const [key, entry] of this.entries) {
      if (entry.resetsAt <= now) this.entries.delete(key);
    }
    this.nextSweepAt = now + this.limit.windowMs;
  }
}

export type { Limit };
export { AttemptLimiter };
