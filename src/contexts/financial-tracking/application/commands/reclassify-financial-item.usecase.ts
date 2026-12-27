// /src/contexts/financial-tracking/application/commands/reclassify-financial-item.usecase.ts
import type { EventBus } from "../../../../platform/events/event-bus.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { FinancialItem } from "../../domain/entities/financial-item.js";
import { FinancialItemNotFoundError } from "../../domain/errors/financial-item-not-found.error.js";
import type { CategoryRepository } from "../../domain/repositories/category.repository.js";
import type { FinancialItemRepository } from "../../domain/repositories/financial-item.repository.js";
import { CategoryAssignmentService } from "../../domain/services/category-assignment.service.js";
import type { CategoryId } from "../../domain/value-objects/category-id.js";
import type { TagId } from "../../domain/value-objects/tag-id.js";
import type { TransferPartWriter } from "../transfer-part-writer.js";

interface ReclassifyFinancialItemInput {
  familyId: FamilyId;
  itemId: FinancialItem["id"];
  newCategoryId: CategoryId;
  newTagId: TagId | null;
}

class ReclassifyFinancialItemUseCase {
  private readonly categoryAssignment: CategoryAssignmentService;

  constructor(
    private readonly itemRepository: FinancialItemRepository,
    categoryRepository: CategoryRepository,
    private readonly eventBus: EventBus,
    private readonly transferPartWriter: TransferPartWriter,
  ) {
    this.categoryAssignment = new CategoryAssignmentService(categoryRepository);
  }

  async execute(input: ReclassifyFinancialItemInput): Promise<FinancialItem> {
    // 1. Buscar el item, validando que pertenezca a la familia
    const item = await this.itemRepository.findById(input.itemId);
    if (!item || item.familyId.toString() !== input.familyId.toString()) {
      throw new FinancialItemNotFoundError(input.itemId.toString());
    }

    // una parte de una transferencia aún unida no se cambia por separado
    await this.transferPartWriter.assertIndependent(item);

    // 2. Validar la nueva categoría y su tag: de la familia y activos
    const { assignment, type } = await this.categoryAssignment.resolve(
      input.familyId,
      input.newCategoryId,
      input.newTagId,
    );

    // 3. Reclasificar
    item.reclassify(assignment, type);

    // 4. Persistir
    await this.transferPartWriter.write(item, (tx) => this.itemRepository.save(item, tx));

    // 5. Publicar eventos
    const events = item.pullDomainEvents();
    for (const event of events) {
      await this.eventBus.publish(event);
    }

    return item;
  }
}

export { ReclassifyFinancialItemUseCase };
