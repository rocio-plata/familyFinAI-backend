// src/contexts/financial-tracking/application/queries/get-default-payment-method.query.ts
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { UserId } from "../../../family-access/domain/value-objects/user-id.js";
import type { PaymentMethodRepository } from "../../domain/repositories/payment-method.repository.js";
import type { UserPaymentMethodPreferenceRepository } from "../../domain/repositories/user-payment-method-preference.repository.js";
import type { PaymentMethodDTO } from "./get-payment-methods.query.js";

type GetDefaultPaymentMethodInput = {
  userId: UserId;
  familyId: FamilyId;
};

/**
 * Medio de pago predeterminado del usuario en una familia, o null si no tiene (o si su
 * preferencia apunta a un medio que ya no existe en esa familia).
 */
class GetDefaultPaymentMethodQuery {
  constructor(
    private readonly preferenceRepository: UserPaymentMethodPreferenceRepository,
    private readonly paymentMethodRepository: PaymentMethodRepository,
  ) {}

  async execute(input: GetDefaultPaymentMethodInput): Promise<PaymentMethodDTO | null> {
    const preference = await this.preferenceRepository.findByUserAndFamily(
      input.userId,
      input.familyId,
    );
    if (!preference) return null;

    const paymentMethod = await this.paymentMethodRepository.findById(
      preference.defaultPaymentMethodId,
    );
    if (!paymentMethod?.familyId.equals(input.familyId)) return null;

    return {
      id: paymentMethod.id,
      familyId: paymentMethod.familyId,
      name: paymentMethod.name,
      status: paymentMethod.status,
    };
  }
}

export type { GetDefaultPaymentMethodInput };
export { GetDefaultPaymentMethodQuery };
