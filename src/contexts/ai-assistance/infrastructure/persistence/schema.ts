// src/contexts/ai-assistance/infrastructure/persistence/schema.ts
import {
  bigint,
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { families } from "../../../family-access/infrastructure/persistence/schema.js";

export const suggestionStatusEnum = pgEnum("suggestion_status", [
  "PENDING",
  "CONFIRMED",
  "DISCARDED",
]);
export const suggestionSourceEnum = pgEnum("suggestion_source", ["TEXT", "RECEIPT"]);
export const suggestionTypeEnum = pgEnum("suggestion_type", ["EXPENSE", "INCOME"]);

export const suggestionTransferIssueEnum = pgEnum("suggestion_transfer_issue", [
  "AMBIGUOUS_FAMILY",
  "OTHER_CURRENCY",
]);

export const suggestions = pgTable(
  "suggestions",
  {
    id: uuid("id").primaryKey(),
    familyId: uuid("family_id")
      .notNull()
      .references(() => families.id),
    requestedBy: uuid("requested_by").notNull(),
    source: suggestionSourceEnum("source").notNull(),
    suggestedType: suggestionTypeEnum("suggested_type").notNull(),
    rawInput: text("raw_input"),
    receiptImageRef: text("receipt_image_ref"),
    merchantName: varchar("merchant_name", { length: 100 }),
    suggestedAmountMinor: bigint("suggested_amount_minor", { mode: "number" }).notNull(),
    suggestedCurrency: varchar("suggested_currency", { length: 3 }).notNull(),
    suggestedCategoryId: uuid("suggested_category_id"),
    suggestedTagId: uuid("suggested_tag_id"),
    suggestedDate: timestamp("suggested_date").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    suggestedTitle: varchar("suggested_title", { length: 100 }),
    confidence: real("confidence").notNull(),
    status: suggestionStatusEnum("status").notNull().default("PENDING"),
    confirmedItemId: uuid("confirmed_item_id"),
    // si es una transferencia, tiene la otra familia o el motivo por el que falta elegirla
    isTransfer: boolean("is_transfer").notNull().default(false),
    counterpartFamilyId: uuid("counterpart_family_id"),
    transferIssue: suggestionTransferIssueEnum("transfer_issue"),
  },
  (table) => ({
    familyStatusIndex: index("suggestions_family_status_idx").on(table.familyId, table.status),
  }),
);

export const merchantCategoryHistory = pgTable(
  "merchant_category_history",
  {
    id: uuid("id").primaryKey(),
    familyId: uuid("family_id")
      .notNull()
      .references(() => families.id),
    merchantName: varchar("merchant_name", { length: 100 }).notNull(),
    categoryId: uuid("category_id").notNull(),
    tagId: uuid("tag_id"),
    timesUsed: integer("times_used").notNull().default(1),
  },
  (table) => ({
    familyMerchantKey: uniqueIndex("merchant_category_history_family_merchant_key").on(
      table.familyId,
      table.merchantName,
    ),
  }),
);

export const aiUsage = pgTable(
  "ai_usage",
  {
    userId: uuid("user_id").notNull(),
    day: varchar("day", { length: 10 }).notNull(),
    used: integer("used").notNull().default(0),
  },
  (table) => ({
    userDayKey: uniqueIndex("ai_usage_user_day_key").on(table.userId, table.day),
  }),
);
