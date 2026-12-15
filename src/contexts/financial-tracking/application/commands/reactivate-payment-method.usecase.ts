// src/contexts/financial-tracking/application/commands/reactivate-payment-method.usecase.ts
import type { GetFamilyMembershipQuery } from "../../../family-access/application/queries/get-family-membership.query.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { UserId } from "../../../family-access/domain/value-objects/user-id.js";
import type { PaymentMethod } from "../../domain/entities/payment-method.js";
import { InsufficientRoleError } from "../../domain/errors/insufficient-role.error.js";
import { PaymentMethodNotFoundError } from "../../domain/errors/payment-method-not-found.error.js";
import type { PaymentMethodRepository } from "../../domain/repositories/payment-method.repository.js";
import type { PaymentMethodId } from "../../domain/value-objects/payment-method-id.js";

type ReactivatePaymentMethodInput = {
  familyId: FamilyId;
  requestedBy: UserId;
  paymentMethodId: PaymentMethodId;
};

/**
 * Inversa de `DeprecatePaymentMethodUseCase`: cualquier miembro puede reactivar un medio
 * archivado de su familia. Es idempotente. No hace falta comprobar duplicados: el nombre ya es
 * único entre los activos y los archivados de la familia.
 */
class ReactivatePaymentMethodUseCase {
  constructor(
    private readonly paymentMethodRepository: PaymentMethodRepository,
    private readonly getFamilyMembership: GetFamilyMembershipQuery,
  ) {}

  async execute(input: ReactivatePaymentMethodInput): Promise<PaymentMethod> {
    const membership = await this.getFamilyMembership.execute({
      familyId: input.familyId,
      userId: input.requestedBy,
    });
    if (!membership) {
      throw new InsufficientRoleError();
    }

    const paymentMethod = await this.paymentMethodRepository.findById(input.paymentMethodId);
    if (!paymentMethod?.familyId.equals(input.familyId)) {
      throw new PaymentMethodNotFoundError(input.paymentMethodId.toString());
    }

    paymentMethod.reactivate();
    await this.paymentMethodRepository.save(paymentMethod);

    return paymentMethod;
  }
}

export type { ReactivatePaymentMethodInput };
export { ReactivatePaymentMethodUseCase };
