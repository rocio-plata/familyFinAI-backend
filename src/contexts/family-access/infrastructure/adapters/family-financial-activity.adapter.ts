// src/contexts/family-access/infrastructure/adapters/family-financial-activity.adapter.ts

import { Period } from "../../../../shared-kernel/domain/period.js";
import type { BudgetRepository } from "../../../budgeting/domain/repositories/budget.repository.js";
import type { FinancialItemRepository } from "../../../financial-tracking/domain/repositories/financial-item.repository.js";
import type { FamilyFinancialActivityPort } from "../../domain/ports/family-financial-activity.port.js";
import type { FamilyId } from "../../domain/value-objects/family-id.js";

class FamilyFinancialActivityAdapter implements FamilyFinancialActivityPort {
  constructor(
    private readonly financialItemRepository: FinancialItemRepository,
    private readonly budgetRepository: BudgetRepository,
  ) {}

  hasItems(familyId: FamilyId): Promise<boolean> {
    return this.financialItemRepository.existsByFamilyId(familyId);
  }

  hasActiveBudgets(familyId: FamilyId): Promise<boolean> {
    // Solo bloquean el mes en curso y los futuros; los pasados conservan su moneda.
    return this.budgetRepository.existsByFamilyIdFromPeriod(familyId, Period.current());
  }
}

export { FamilyFinancialActivityAdapter };
