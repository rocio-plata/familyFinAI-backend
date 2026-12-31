// src/platform/db/unit-of-work.ts

import { db } from "./connection.js";

type TransactionClient = Parameters<Parameters<typeof db.transaction>[0]>[0];

interface UnitOfWork {
  run<T>(work: (tx?: TransactionClient) => Promise<T>): Promise<T>;
}

class DrizzleUnitOfWork implements UnitOfWork {
  async run<T>(work: (tx?: TransactionClient) => Promise<T>): Promise<T> {
    return db.transaction(work);
  }
}

class DirectUnitOfWork implements UnitOfWork {
  async run<T>(work: (tx?: TransactionClient) => Promise<T>): Promise<T> {
    return work();
  }
}

const DEADLOCK_ATTEMPTS = 3;

/**
 * Repite la transacción si PostgreSQL la cancela por un interbloqueo con otra. Solo para trabajos
 * que vuelven a leer todo al empezar y no hacen nada fuera de la transacción.
 */
class DeadlockRetryUnitOfWork implements UnitOfWork {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  async run<T>(work: (tx?: TransactionClient) => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await this.unitOfWork.run(work);
      } catch (error) {
        if (attempt === DEADLOCK_ATTEMPTS || !isDeadlock(error)) throw error;
      }
    }
  }
}

function isDeadlock(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  // Drizzle envuelve el error de PostgreSQL
  return ((error.cause ?? error) as { code?: string }).code === "40P01";
}

export type { TransactionClient, UnitOfWork };
export { DeadlockRetryUnitOfWork, DirectUnitOfWork, DrizzleUnitOfWork };
