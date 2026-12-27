// src/contexts/financial-tracking/domain/services/payment-method-assignment.service.ts
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import { PaymentMethodNotActiveError } from "../errors/payment-method-not-active.error.js";
import { PaymentMethodNotFoundError } from "../errors/payment-method-not-found.error.js";
import type { PaymentMethodRepository } from "../repositories/payment-method.repository.js";
import { CategoryStatus } from "../value-objects/category-status.js";
import type { PaymentMethodId } from "../value-objects/payment-method-id.js";

/** Comprueba que un movimiento de la familia puede usar el medio de pago: propio de ella y activo. */
class PaymentMethodAssignmentService {
  constructor(private readonly paymentMethodRepository: PaymentMethodRepository) {}

  async assertUsable(familyId: FamilyId, paymentMethodId: PaymentMethodId): Promise<void> {
    const paymentMethod = await this.paymentMethodRepository.findById(paymentMethodId);
    if (!paymentMethod?.familyId.equals(familyId)) {
      throw new PaymentMethodNotFoundError(paymentMethodId.toString());
    }
    if (paymentMethod.status !== CategoryStatus.Active) {
      throw new PaymentMethodNotActiveError(paymentMethodId.toString());
    }
  }
}

export { PaymentMethodAssignmentService };
