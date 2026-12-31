// tests/integration/contexts/budgeting/infrastructure/persistence/monthly-budgets-migration.test.ts
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { after, describe, test } from "node:test";
import { pool } from "../../../../../../src/platform/db/connection.js";
import { Period } from "../../../../../../src/shared-kernel/domain/period.js";

// Requiere DATABASE_URL apuntando a un Postgres real con las migraciones aplicadas.
const skip = process.env.DATABASE_URL ? false : "requiere DATABASE_URL";

describe("Migración 0016: configuraciones recurrentes a presupuestos por mes", () => {
  after(async () => {
    if (!skip) await pool.end();
  });

  test("convierte las configuraciones vigentes sin tocar las tablas antiguas", {
    skip,
  }, async () => {
    const migration = await readFile(
      new URL(
        "../../../../../../src/platform/db/migrations/0016_monthly_budgets.sql",
        import.meta.url,
      ),
      "utf8",
    );
    const backfill = migration.split("--> statement-breakpoint").at(-1) ?? "";
    const current = Period.current().toString();
    const past = Period.current().previous().toString();
    const future = Period.current().next().toString();
    const familyId = randomUUID();
    const [food, income, orphan, inactive, zero] = [1, 2, 3, 4, 5].map(() => randomUUID());
    const client = await pool.connect();

    try {
      // Todo dentro de una transacción que se revierte al terminar.
      await client.query("BEGIN");
      await client.query("INSERT INTO families (id, name, created_by) VALUES ($1, $2, $3)", [
        familyId,
        "Familia de prueba",
        randomUUID(),
      ]);
      for (const [id, type] of [
        [food, "EXPENSE"],
        [income, "INCOME"],
        [inactive, "EXPENSE"],
        [zero, "EXPENSE"],
      ]) {
        await client.query(
          "INSERT INTO categories (id, family_id, type, name) VALUES ($1, $2, $3, $4)",
          [id, familyId, type, `${type} ${id}`.slice(0, 50)],
        );
      }
      const configure = (categoryId: unknown, amount: number, overrides = {}, active = true) =>
        client.query(
          `INSERT INTO budget_configurations
             (id, family_id, category_id, default_amount_minor, default_currency,
              overrides, is_active)
           VALUES ($1, $2, $3, $4, 'CLP', $5, $6)`,
          [randomUUID(), familyId, categoryId, amount, JSON.stringify(overrides), active],
        );
      await configure(food, 1000, { [future]: { amountMinor: 3000, currency: "CLP" } });
      await configure(income, 1000);
      await configure(orphan, 1000);
      await configure(inactive, 1000, {}, false);
      await configure(zero, 0);
      await client.query(
        `INSERT INTO budget_period_statuses
           (id, family_id, category_id, period, limit_amount_minor, spent_minor, currency)
         VALUES ($1, $2, $3, $4, 800, 100, 'CLP')`,
        [randomUUID(), familyId, food, past],
      );

      await client.query(backfill);

      const { rows } = await client.query(
        `SELECT category_id, period, amount_minor::int AS amount FROM budgets
         WHERE family_id = $1 ORDER BY period`,
        [familyId],
      );
      assert.deepEqual(rows, [
        { category_id: food, period: past, amount: 800 },
        { category_id: food, period: current, amount: 1000 },
        { category_id: food, period: future, amount: 3000 },
      ]);
      const legacy = await client.query(
        "SELECT count(*)::int AS total FROM budget_configurations WHERE family_id = $1",
        [familyId],
      );
      assert.equal(legacy.rows[0].total, 5);
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });
});
