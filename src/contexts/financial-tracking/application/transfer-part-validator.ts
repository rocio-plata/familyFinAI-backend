// src/contexts/financial-tracking/application/transfer-part-validator.ts
import type { Money } from "../../../shared-kernel/domain/money.js";
import { CurrencyMismatchError } from "../../../shared-kernel/errors/currency-mismatch.error.js";
import { DomainError } from "../../../shared-kernel/errors/domain-error.js";
import type { FamilySummary } from "../../family-access/application/queries/get-family-summaries.query.js";
import { TransferCategoryTypeMismatchError } from "../domain/errors/transfer-category-type-mismatch.error.js";
import { type TransferSide, TransferSideError } from "../domain/errors/transfer-side.error.js";
import type { CategoryRepository } from "../domain/repositories/category.repository.js";
import type { PaymentMethodRepository } from "../domain/repositories/payment-method.repository.js";
import { CategoryAssignmentService } from "../domain/services/category-assignment.service.js";
import { PaymentMethodAssignmentService } from "../domain/services/payment-method-assignment.service.js";
import type { CategoryAssignment } from "../domain/value-objects/category-assignment.js";
import type { CategoryId } from "../domain/value-objects/category-id.js";
import type { PaymentMethodId } from "../domain/value-objects/payment-method-id.js";
import type { TagId } from "../domain/value-objects/tag-id.js";
import {
  type TransferDirection,
  typeForDirection,
} from "../domain/value-objects/transfer-direction.js";

type TransferPartContext = {
  side: TransferSide;
  family: FamilySummary;
  /** Sentido visto desde la familia de esta parte. */
  direction: TransferDirection;
};

type CategoryChoice = { categoryId: CategoryId; tagId: TagId | null };

/** Valida lo que cada familia pone en su parte; todo error indica de qué lado es. */
class TransferPartValidator {
  private readonly categoryAssignment: CategoryAssignmentService;
  private readonly paymentMethodAssignment: PaymentMethodAssignmentService;

  constructor(
    categoryRepository: CategoryRepository,
    paymentMethodRepository: PaymentMethodRepository,
  ) {
    this.categoryAssignment = new CategoryAssignmentService(categoryRepository);
    this.paymentMethodAssignment = new PaymentMethodAssignmentService(paymentMethodRepository);
  }

  async assertCurrency({ side, family }: TransferPartContext, amount: Money): Promise<void> {
    await onSide(side, async () => {
      if (!family.defaultCurrency.equals(amount.currency)) {
        throw new CurrencyMismatchError(
          family.defaultCurrency.toString(),
          amount.currency.toString(),
        );
      }
    });
  }

  async resolveCategory(
    { side, family, direction }: TransferPartContext,
    { categoryId, tagId }: CategoryChoice,
  ): Promise<CategoryAssignment> {
    return onSide(side, async () => {
      const { assignment, type } = await this.categoryAssignment.resolve(
        family.familyId,
        categoryId,
        tagId,
      );
      const expectedType = typeForDirection(direction);
      if (type !== expectedType) {
        throw new TransferCategoryTypeMismatchError(categoryId.toString(), expectedType);
      }
      return assignment;
    });
  }

  async assertPaymentMethod(
    { side, family }: TransferPartContext,
    paymentMethodId: PaymentMethodId,
  ): Promise<void> {
    await onSide(side, () =>
      this.paymentMethodAssignment.assertUsable(family.familyId, paymentMethodId),
    );
  }
}

async function onSide<T>(side: TransferSide, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof DomainError) throw new TransferSideError(side, error);
    throw error;
  }
}

export type { CategoryChoice, TransferPartContext };
export { TransferPartValidator };
