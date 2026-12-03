// src/contexts/budgeting/domain/value-objects/budget-id.ts
import { randomUUID } from "node:crypto";

class BudgetId {
  private constructor(private readonly value: string) {}

  static generate(): BudgetId {
    return new BudgetId(randomUUID());
  }

  static of(value: string): BudgetId {
    return new BudgetId(value);
  }

  toString(): string {
    return this.value;
  }

  equals(other: BudgetId): boolean {
    return this.value === other.value;
  }
}

export { BudgetId };
