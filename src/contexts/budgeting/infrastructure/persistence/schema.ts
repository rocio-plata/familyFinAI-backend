// src/contexts/budgeting/infrastructure/persistence/schema.ts
import {
  bigint,
  boolean,
  index,
  jsonb,
  pgTable,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { families } from "../../../family-access/infrastructure/persistence/schema.js";

// Un presupuesto por familia, categoría de gasto y mes (YYYY-MM).
export const budgets = pgTable(
  "budgets",
  {
    id: uuid("id").primaryKey(),
    familyId: uuid("family_id")
      .notNull()
      .references(() => families.id),
    categoryId: uuid("category_id").notNull(),
    period: varchar("period", { length: 7 }).notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: varchar("currency", { length: 3 }).notNull(),
  },
  (table) => ({
    familyPeriodIndex: index("budgets_family_period_idx").on(table.familyId, table.period),
    naturalKey: uniqueIndex("budgets_natural_key").on(
      table.familyId,
      table.categoryId,
      table.period,
    ),
  }),
);

// Tablas del modelo recurrente anterior. La aplicación ya no las lee ni las escribe; se
// conservan para no perder datos (la migración 0016 copió de ellas a `budgets`).
export const budgetConfigurations = pgTable(
  "budget_configurations",
  {
    id: uuid("id").primaryKey(),
    familyId: uuid("family_id")
      .notNull()
      .references(() => families.id),
    categoryId: uuid("category_id").notNull(),
    defaultAmountMinor: bigint("default_amount_minor", { mode: "number" }).notNull(),
    defaultCurrency: varchar("default_currency", { length: 3 }).notNull(),
    overrides: jsonb("overrides").notNull().default({}),
    isActive: boolean("is_active").notNull().default(true),
  },
  (table) => ({
    familyIdIndex: index("budget_configurations_family_id_idx").on(table.familyId),
    familyCategoryIndex: uniqueIndex("budget_configurations_family_category_idx").on(
      table.familyId,
      table.categoryId,
    ),
  }),
);

export const budgetPeriodStatuses = pgTable(
  "budget_period_statuses",
  {
    id: uuid("id").primaryKey(),
    familyId: uuid("family_id")
      .notNull()
      .references(() => families.id),
    categoryId: uuid("category_id").notNull(),
    period: varchar("period", { length: 7 }).notNull(),
    limitAmountMinor: bigint("limit_amount_minor", { mode: "number" }).notNull(),
    spentMinor: bigint("spent_minor", { mode: "number" }).notNull().default(0),
    currency: varchar("currency", { length: 3 }).notNull(),
  },
  (table) => ({
    familyPeriodIndex: index("budget_period_statuses_family_period_idx").on(
      table.familyId,
      table.period,
    ),
    familyCategoryPeriodIndex: uniqueIndex("budget_period_statuses_natural_key").on(
      table.familyId,
      table.categoryId,
      table.period,
    ),
  }),
);
