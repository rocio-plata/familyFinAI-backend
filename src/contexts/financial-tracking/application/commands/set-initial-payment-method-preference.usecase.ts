// src/contexts/financial-tracking/application/commands/set-initial-payment-method-preference.usecase.ts
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { UserId } from "../../../family-access/domain/value-objects/user-id.js";
import type { PaymentMethod } from "../../domain/entities/payment-method.js";
import { UserPaymentMethodPreference } from "../../domain/entities/user-payment-method-preference.js";
import type { PaymentMethodRepository } from "../../domain/repositories/payment-method.repository.js";
import type { UserPaymentMethodPreferenceRepository } from "../../domain/repositories/user-payment-method-preference.repository.js";
import { CategoryStatus } from "../../domain/value-objects/category-status.js";
import { PaymentMethodName } from "../../domain/value-objects/payment-method-name.js";

interface SetInitialPaymentMethodPreferenceInput {
  userId: UserId;
  familyId: FamilyId;
}

class SetInitialPaymentMethodPreferenceUseCase {
  constructor(
    private readonly paymentMethodRepository: PaymentMethodRepository,
    private readonly preferenceRepository: UserPaymentMethodPreferenceRepository,
  ) {}

  async execute(input: SetInitialPaymentMethodPreferenceInput): Promise<void> {
    const existingPreference = await this.preferenceRepository.findByUserAndFamily(
      input.userId,
      input.familyId,
    );
    if (existingPreference) return;

    const paymentMethods = await this.paymentMethodRepository.findByFamilyId(input.familyId);
    const initialPaymentMethod = this.selectInitialPaymentMethod(paymentMethods);
    if (!initialPaymentMethod) return;

    await this.preferenceRepository.save(
      UserPaymentMethodPreference.create(input.userId, input.familyId, initialPaymentMethod.id),
    );
  }

  /**
   * Prefiere "Efectivo"; si no existe o no está activo, usa el primer medio activo por nombre.
   * Devuelve null si la familia no tiene medios activos.
   */
  private selectInitialPaymentMethod(paymentMethods: PaymentMethod[]): PaymentMethod | null {
    const active = paymentMethods.filter(
      (paymentMethod) => paymentMethod.status === CategoryStatus.Active,
    );
    const cash = active.find((paymentMethod) =>
      paymentMethod.name.equals(PaymentMethodName.of("Efectivo")),
    );
    if (cash) return cash;

    const [first] = active.sort((a, b) => a.name.toString().localeCompare(b.name.toString(), "es"));
    return first ?? null;
  }
}

export type { SetInitialPaymentMethodPreferenceInput };
export { SetInitialPaymentMethodPreferenceUseCase };
