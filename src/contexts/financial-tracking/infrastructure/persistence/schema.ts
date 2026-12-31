// src/contexts/financial-tracking/infrastructure/persistence/schema.ts

import {
  bigint,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { families } from "../../../family-access/infrastructure/persistence/schema.js";

export const financialItemTypeEnum = pgEnum("financial_item_type", ["EXPENSE", "INCOME"]);
export const categoryStatusEnum = pgEnum("category_status", ["ACTIVE", "DEPRECATED"]);

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey(),
    familyId: uuid("family_id")
      .notNull()
      .references(() => families.id),
    type: financialItemTypeEnum("type").notNull(),
    name: varchar("name", { length: 50 }).notNull(),
    icon: varchar("icon", { length: 40 }),
    color: varchar("color", { length: 40 }),
    status: categoryStatusEnum("status").notNull().default("ACTIVE"),
    deprecatedAt: timestamp("deprecated_at"),
    displayOrder: integer("display_order").notNull().default(0),
  },
  (table) => ({
    familyIdIndex: index("categories_family_id_idx").on(table.familyId),
  }),
);

export const tags = pgTable(
  "tags",
  {
    id: uuid("id").primaryKey(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 30 }).notNull(),
    displayOrder: integer("display_order").notNull(),
    status: categoryStatusEnum("status").notNull().default("ACTIVE"),
  },
  (table) => ({
    categoryIdIndex: index("tags_category_id_idx").on(table.categoryId),
  }),
);

export const paymentMethods = pgTable(
  "payment_methods",
  {
    id: uuid("id").primaryKey(),
    familyId: uuid("family_id")
      .notNull()
      .references(() => families.id),
    name: varchar("name", { length: 40 }).notNull(),
    status: categoryStatusEnum("status").notNull().default("ACTIVE"),
  },
  (table) => ({
    familyIdIndex: index("payment_methods_family_id_idx").on(table.familyId),
    familyNameUnique: uniqueIndex("payment_methods_family_name_unique").on(
      table.familyId,
      table.name,
    ),
  }),
);

export const userPaymentMethodPreferences = pgTable(
  "user_payment_method_preferences",
  {
    userId: uuid("user_id").notNull(),
    familyId: uuid("family_id")
      .notNull()
      .references(() => families.id),
    defaultPaymentMethodId: uuid("default_payment_method_id")
      .notNull()
      .references(() => paymentMethods.id),
  },
  (table) => ({
    primaryKey: primaryKey({ columns: [table.userId, table.familyId] }),
    paymentMethodIdIndex: index("user_payment_method_preferences_payment_method_id_idx").on(
      table.defaultPaymentMethodId,
    ),
  }),
);

export const transfers = pgTable(
  "transfers",
  {
    id: uuid("id").primaryKey(),
    sourceFamilyId: uuid("source_family_id").notNull(),
    destinationFamilyId: uuid("destination_family_id").notNull(),
    createdBy: uuid("created_by").notNull(),
    // no nulo: las dos partes ya se gestionan por separado y no vuelven a unirse
    separatedAt: timestamp("separated_at"),
    // nombre que tenía la familia eliminada; no hay clave foránea para conservar su id
    deletedFamilyName: varchar("deleted_family_name", { length: 60 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => ({
    sourceFamilyIdIndex: index("transfers_source_family_id_idx").on(table.sourceFamilyId),
    destinationFamilyIdIndex: index("transfers_destination_family_id_idx").on(
      table.destinationFamilyId,
    ),
  }),
);

export const financialItems = pgTable(
  "financial_items",
  {
    id: uuid("id").primaryKey(),
    familyId: uuid("family_id")
      .notNull()
      .references(() => families.id),
    recordedBy: uuid("recorded_by").notNull(),
    paymentMethodId: uuid("payment_method_id")
      .notNull()
      .references(() => paymentMethods.id),
    type: financialItemTypeEnum("type").notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: varchar("currency", { length: 3 }).notNull(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id),
    tagId: uuid("tag_id").references(() => tags.id),
    title: varchar("title", { length: 100 }).notNull(),
    note: text("note"),
    occurredOn: timestamp("occurred_on").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    transferId: uuid("transfer_id").references(() => transfers.id),
  },
  (table) => ({
    familyIdIndex: index("financial_items_family_id_idx").on(table.familyId),
    familyOccurredOnIndex: index("financial_items_family_occurred_on_idx").on(
      table.familyId,
      table.occurredOn,
    ),
    // como mucho un gasto y un ingreso por transferencia
    transferTypeUnique: uniqueIndex("financial_items_transfer_type_unique").on(
      table.transferId,
      table.type,
    ),
  }),
);
