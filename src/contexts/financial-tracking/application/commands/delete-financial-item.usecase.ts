// /src/contexts/financial-tracking/application/commands/delete-financial-item.usecase.ts
import type { EventBus } from "../../../../platform/events/event-bus.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { FinancialItem } from "../../domain/entities/financial-item.js";
import { FinancialItemNotFoundError } from "../../domain/errors/financial-item-not-found.error.js";
import type { FinancialItemRepository } from "../../domain/repositories/financial-item.repository.js";
import type { TransferPartWriter } from "../transfer-part-writer.js";

interface DeleteFinancialItemInput {
  familyId: FamilyId;
  itemId: FinancialItem["id"];
}

class DeleteFinancialItemUseCase {
  constructor(
    private readonly itemRepository: FinancialItemRepository,
    private readonly eventBus: EventBus,
    private readonly transferPartWriter: TransferPartWriter,
  ) {}

  async execute(input: DeleteFinancialItemInput): Promise<void> {
    // 1. Buscar el item, validando que pertenezca a la familia
    const item = await this.itemRepository.findById(input.itemId);
    if (!item || item.familyId.toString() !== input.familyId.toString()) {
      throw new FinancialItemNotFoundError(input.itemId.toString());
    }

    // 2. Una parte de una transferencia aún unida no se elimina por separado
    await this.transferPartWriter.assertIndependent(item);

    // 3. Eliminar
    await this.transferPartWriter.write(item, (tx) => this.itemRepository.delete(item.id, tx));

    // 4. Publicar evento para que Budgeting/Reporting reviertan el efecto de ItemRecorded
    item.markAsDeleted();
    for (const event of item.pullDomainEvents()) {
      await this.eventBus.publish(event);
    }
  }
}

export { DeleteFinancialItemUseCase };
