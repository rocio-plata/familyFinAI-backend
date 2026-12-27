// src/contexts/financial-tracking/domain/services/category-assignment.service.ts
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import { CategoryNotActiveError } from "../errors/category-not-active.error.js";
import { CategoryNotFoundError } from "../errors/category-not-found.error.js";
import { TagDoesNotBelongToCategoryError } from "../errors/tag-does-not-belong-to-category.error.js";
import { TagNotActiveError } from "../errors/tag-not-active.error.js";
import type { CategoryRepository } from "../repositories/category.repository.js";
import { CategoryAssignment } from "../value-objects/category-assignment.js";
import type { CategoryId } from "../value-objects/category-id.js";
import { CategoryStatus } from "../value-objects/category-status.js";
import type { FinancialItemType } from "../value-objects/financial-item-type.js";
import type { TagId } from "../value-objects/tag-id.js";
import { TagStatus } from "../value-objects/tag-status.js";

type ResolvedCategoryAssignment = {
  assignment: CategoryAssignment;
  type: FinancialItemType;
};

/** Categoría y etiqueta que un movimiento de la familia puede usar: propias de ella y activas. */
class CategoryAssignmentService {
  constructor(private readonly categoryRepository: CategoryRepository) {}

  async resolve(
    familyId: FamilyId,
    categoryId: CategoryId,
    tagId: TagId | null,
  ): Promise<ResolvedCategoryAssignment> {
    const category = await this.categoryRepository.findById(categoryId);
    // una categoría de otra familia se responde como inexistente, para no revelar que existe
    if (!category?.familyId.equals(familyId)) {
      throw new CategoryNotFoundError(categoryId.toString());
    }
    if (category.status !== CategoryStatus.Active) {
      throw new CategoryNotActiveError(categoryId.toString());
    }

    if (tagId !== null) {
      const tag = category.tags.find((candidate) => candidate.id.equals(tagId));
      if (!tag) {
        throw new TagDoesNotBelongToCategoryError(tagId.toString(), categoryId.toString());
      }
      if (tag.status !== TagStatus.Active) throw new TagNotActiveError(tagId.toString());
    }

    return { assignment: CategoryAssignment.of(categoryId, tagId), type: category.type };
  }
}

export type { ResolvedCategoryAssignment };
export { CategoryAssignmentService };
