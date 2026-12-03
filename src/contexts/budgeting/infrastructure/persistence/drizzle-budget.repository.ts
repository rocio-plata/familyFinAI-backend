// src/contexts/budgeting/infrastructure/persistence/drizzle-budget.repository.ts
import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "../../../../platform/db/connection.js";
import type { TransactionClient } from "../../../../platform/db/unit-of-work.js";
import type { Period } from "../../../../shared-kernel/domain/period.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { CategoryId } from "../../../financial-tracking/domain/value-objects/category-id.js";
import { Budget } from "../../domain/entities/budget.js";
import { BudgetPeriodNotEmptyError } from "../../domain/errors/budget-period-not-empty.error.js";
import { DuplicateBudgetError } from "../../domain/errors/duplicate-budget.error.js";
import type { BudgetRepository } from "../../domain/repositories/budget.repository.js";
import type { BudgetId } from "../../domain/value-objects/budget-id.js";
import { budgets } from "./schema.js";

class DrizzleBudgetRepository implements BudgetRepository {
  async insert(budget: Budget): Promise<void> {
    await db.transaction(async (tx) => {
      await lockPeriod(tx, budget.familyId, budget.period);
      const inserted = await tx
        .insert(budgets)
        .values(toRow(budget))
        .onConflictDoNothing({
          target: [budgets.familyId, budgets.categoryId, budgets.period],
        })
        .returning({ id: budgets.id });
      if (inserted.length === 0) {
        throw new DuplicateBudgetError(budget.categoryId.toString(), budget.period.toString());
      }
    });
  }

  async insertIntoEmptyPeriod(
    familyId: FamilyId,
    period: Period,
    newBudgets: Budget[],
  ): Promise<void> {
    await db.transaction(async (tx) => {
      await lockPeriod(tx, familyId, period);
      const existing = await tx
        .select({ id: budgets.id })
        .from(budgets)
        .where(
          and(eq(budgets.familyId, familyId.toString()), eq(budgets.period, period.toString())),
        )
        .limit(1);
      if (existing.length > 0) {
        throw new BudgetPeriodNotEmptyError(period.toString());
      }
      if (newBudgets.length > 0) {
        await tx.insert(budgets).values(newBudgets.map(toRow));
      }
    });
  }

  async updateLimitAmount(budget: Budget): Promise<void> {
    await db
      .update(budgets)
      .set({ amountMinor: budget.limitAmount.minorUnits })
      .where(eq(budgets.id, budget.id.toString()));
  }

  async findById(id: BudgetId): Promise<Budget | null> {
    const [row] = await db.select().from(budgets).where(eq(budgets.id, id.toString()));
    return row ? toDomain(row) : null;
  }

  async findByFamilyIdAndPeriod(familyId: FamilyId, period: Period): Promise<Budget[]> {
    const rows = await db
      .select()
      .from(budgets)
      .where(and(eq(budgets.familyId, familyId.toString()), eq(budgets.period, period.toString())));
    return rows.map(toDomain);
  }

  async existsByFamilyIdFromPeriod(familyId: FamilyId, period: Period): Promise<boolean> {
    const rows = await db
      .select({ id: budgets.id })
      .from(budgets)
      .where(and(eq(budgets.familyId, familyId.toString()), gte(budgets.period, period.toString())))
      .limit(1);
    return rows.length > 0;
  }

  async delete(id: BudgetId): Promise<void> {
    await db.delete(budgets).where(eq(budgets.id, id.toString()));
  }

  async deleteByCategoryId(familyId: FamilyId, categoryId: CategoryId): Promise<void> {
    await db
      .delete(budgets)
      .where(
        and(
          eq(budgets.familyId, familyId.toString()),
          eq(budgets.categoryId, categoryId.toString()),
        ),
      );
  }
}

// Serializa altas y copias del mismo mes para que una copia no se mezcle con un alta simultánea.
async function lockPeriod(tx: TransactionClient, familyId: FamilyId, period: Period) {
  const key = `budgets:${familyId.toString()}:${period.toString()}`;
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`);
}

function toRow(budget: Budget): typeof budgets.$inferInsert {
  return {
    id: budget.id.toString(),
    familyId: budget.familyId.toString(),
    categoryId: budget.categoryId.toString(),
    period: budget.period.toString(),
    amountMinor: budget.limitAmount.minorUnits,
    currency: budget.limitAmount.currency.toString(),
  };
}

function toDomain(row: typeof budgets.$inferSelect): Budget {
  return Budget.reconstitute({
    id: row.id,
    familyId: row.familyId,
    categoryId: row.categoryId,
    period: row.period,
    amount: row.amountMinor,
    currency: row.currency,
  });
}

export { DrizzleBudgetRepository };
