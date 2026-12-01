// src/contexts/financial-tracking/infrastructure/persistence/drizzle-category.repository.ts

import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { db } from "../../../../platform/db/connection.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import { Category } from "../../domain/entities/category.js";
import type { CategoryRepository } from "../../domain/repositories/category.repository.js";
import type { CategoryId } from "../../domain/value-objects/category-id.js";
import { CategoryStatus } from "../../domain/value-objects/category-status.js";
import { FinancialItemType } from "../../domain/value-objects/financial-item-type.js";
import { TagStatus } from "../../domain/value-objects/tag-status.js";
import { categories, tags } from "./schema.js";

class DrizzleCategoryRepository implements CategoryRepository {
  async save(category: Category): Promise<void> {
    await db.transaction(async (tx) => {
      await tx
        .insert(categories)
        .values({
          id: category.id.toString(),
          familyId: category.familyId.toString(),
          type: category.type,
          name: category.name.toString(),
          icon: category.icon?.toString() ?? null,
          color: category.color?.toString() ?? null,
          status: category.status,
          deprecatedAt: category.deprecatedAt,
          displayOrder: category.displayOrder,
        })
        .onConflictDoUpdate({
          target: categories.id,
          set: {
            name: category.name.toString(),
            icon: category.icon?.toString() ?? null,
            color: category.color?.toString() ?? null,
            status: category.status,
            deprecatedAt: category.deprecatedAt,
            displayOrder: category.displayOrder,
          },
        });

      // Los tags se upsertan: borrarlos fallaría si ya tienen movimientos asociados.
      const categoryId = category.id.toString();
      if (category.tags.length === 0) {
        await tx.delete(tags).where(eq(tags.categoryId, categoryId));
        return;
      }

      await tx.delete(tags).where(
        and(
          eq(tags.categoryId, categoryId),
          notInArray(
            tags.id,
            category.tags.map((tag) => tag.id.toString()),
          ),
        ),
      );
      await tx
        .insert(tags)
        .values(
          category.tags.map((tag) => ({
            id: tag.id.toString(),
            categoryId,
            name: tag.name.toString(),
            displayOrder: tag.displayOrder,
            status: tag.status,
          })),
        )
        .onConflictDoUpdate({
          target: tags.id,
          set: {
            name: sql`excluded.name`,
            displayOrder: sql`excluded.display_order`,
            status: sql`excluded.status`,
          },
        });
    });
  }

  async findById(categoryId: CategoryId): Promise<Category | null> {
    const categoryRow = (
      await db.select().from(categories).where(eq(categories.id, categoryId.toString())).limit(1)
    )[0];
    if (!categoryRow) return null;

    const tagRows = await db.select().from(tags).where(eq(tags.categoryId, categoryId.toString()));
    return this.toDomain(categoryRow, tagRows);
  }

  async findByFamilyId(familyId: FamilyId): Promise<Category[]> {
    const categoryRows = await db
      .select()
      .from(categories)
      .where(eq(categories.familyId, familyId.toString()));
    if (categoryRows.length === 0) return [];
    const tagRows = await db
      .select()
      .from(tags)
      .where(
        inArray(
          tags.categoryId,
          categoryRows.map((row) => row.id),
        ),
      );

    return categoryRows.map((categoryRow) =>
      this.toDomain(
        categoryRow,
        tagRows.filter((tagRow) => tagRow.categoryId === categoryRow.id),
      ),
    );
  }

  async delete(categoryId: CategoryId): Promise<void> {
    await db.delete(categories).where(eq(categories.id, categoryId.toString()));
  }

  private toDomain(
    categoryRow: typeof categories.$inferSelect,
    tagRows: (typeof tags.$inferSelect)[],
  ): Category {
    return Category.reconstitute({
      id: categoryRow.id,
      familyId: categoryRow.familyId,
      type: categoryRow.type === "EXPENSE" ? FinancialItemType.Expense : FinancialItemType.Income,
      name: categoryRow.name,
      icon: categoryRow.icon,
      color: categoryRow.color,
      status: categoryRow.status === "ACTIVE" ? CategoryStatus.Active : CategoryStatus.Deprecated,
      deprecatedAt: categoryRow.deprecatedAt,
      displayOrder: categoryRow.displayOrder,
      tags: tagRows.map((tagRow) => ({
        id: tagRow.id,
        name: tagRow.name,
        displayOrder: tagRow.displayOrder,
        status: tagRow.status === "ACTIVE" ? TagStatus.Active : TagStatus.Deprecated,
      })),
    });
  }
}

export { DrizzleCategoryRepository };
