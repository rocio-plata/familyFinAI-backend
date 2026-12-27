// src/contexts/financial-tracking/domain/value-objects/transfer-id.ts
import { randomUUID } from "node:crypto";
import { isValidUUID } from "../../../../shared-kernel/domain/uuid.js";
import { InvalidTransferIdError } from "../errors/invalid-id.error.js";

class TransferId {
  private constructor(private readonly value: string) {}

  static generate(): TransferId {
    return new TransferId(randomUUID());
  }

  static of(value: string): TransferId {
    if (!isValidUUID(value)) throw new InvalidTransferIdError(value);
    return new TransferId(value);
  }

  toString(): string {
    return this.value;
  }

  equals(other: TransferId): boolean {
    return this.value === other.value;
  }
}

export { TransferId };
