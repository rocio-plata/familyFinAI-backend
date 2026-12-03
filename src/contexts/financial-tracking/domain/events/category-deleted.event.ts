// src/contexts/financial-tracking/domain/events/category-deleted.event.ts
import { DomainEvent } from "../../../../shared-kernel/domain/domain-event.js";
import type { CategoryId } from "../value-objects/category-id.js";

class CategoryDeleted extends DomainEvent {
  readonly eventName = "financial-tracking.category-deleted";

  constructor(
    readonly categoryId: CategoryId,
    readonly familyId: string,
  ) {
    super();
  }
}

export { CategoryDeleted };
