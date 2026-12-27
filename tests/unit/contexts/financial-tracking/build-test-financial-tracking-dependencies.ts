// tests/unit/contexts/financial-tracking/build-test-financial-tracking-dependencies.ts
import type { FinancialTrackingModuleDependencies } from "../../../../src/contexts/financial-tracking/financial-tracking.module.js";
import { InMemoryPaymentMethodRepository } from "../../../../src/contexts/financial-tracking/infrastructure/persistence/in-memory-payment-method.repository.js";
import { InMemoryTransferRepository } from "../../../../src/contexts/financial-tracking/infrastructure/persistence/in-memory-transfer.repository.js";
import { InMemoryUserPaymentMethodPreferenceRepository } from "../../../../src/contexts/financial-tracking/infrastructure/persistence/in-memory-user-payment-method-preference.repository.js";
import { DirectUnitOfWork } from "../../../../src/platform/db/unit-of-work.js";
import { FakeEventBus } from "../../shared/doubles/fake-event-bus.js";
import { InMemoryCategoryRepository } from "./doubles/in-memory-category.repository.js";
import { InMemoryFinancialItemRepository } from "./doubles/in-memory-financial-item.repository.js";

function buildTestFinancialTrackingDependencies(
  overrides: Partial<FinancialTrackingModuleDependencies> = {},
): FinancialTrackingModuleDependencies {
  const financialItemRepository =
    overrides.financialItemRepository ?? new InMemoryFinancialItemRepository();
  return {
    categoryRepository: overrides.categoryRepository ?? new InMemoryCategoryRepository(),
    financialItemRepository,
    paymentMethodRepository:
      overrides.paymentMethodRepository ?? new InMemoryPaymentMethodRepository(),
    preferenceRepository:
      overrides.preferenceRepository ?? new InMemoryUserPaymentMethodPreferenceRepository(),
    transferRepository:
      overrides.transferRepository ?? new InMemoryTransferRepository(financialItemRepository),
    unitOfWork: overrides.unitOfWork ?? new DirectUnitOfWork(),
    eventBus: overrides.eventBus ?? new FakeEventBus(),
  };
}

export { buildTestFinancialTrackingDependencies };
