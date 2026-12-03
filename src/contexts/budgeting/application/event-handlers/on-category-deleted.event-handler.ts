// src/contexts/budgeting/application/event-handlers/on-category-deleted.event-handler.ts
import { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { CategoryDeleted } from "../../../financial-tracking/domain/events/category-deleted.event.js";
import type { BudgetRepository } from "../../domain/repositories/budget.repository.js";

class OnCategoryDeletedEventHandler {
  constructor(private readonly budgetRepository: BudgetRepository) {}

  async handle(event: CategoryDeleted): Promise<void> {
    await this.budgetRepository.deleteByCategoryId(FamilyId.of(event.familyId), event.categoryId);
  }
}

export { OnCategoryDeletedEventHandler };
