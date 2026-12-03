// src/contexts/budgeting/domain/entities/budget.ts
import { Currency } from "../../../../shared-kernel/domain/currency.js";
import { Money } from "../../../../shared-kernel/domain/money.js";
import { Period } from "../../../../shared-kernel/domain/period.js";
import { CurrencyMismatchError } from "../../../../shared-kernel/errors/currency-mismatch.error.js";
import { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import { CategoryId } from "../../../financial-tracking/domain/value-objects/category-id.js";
import { InvalidBudgetAmountError } from "../errors/invalid-budget-amount.error.js";
import { BudgetId } from "../value-objects/budget-id.js";

// Presupuesto de una categoría de gasto en un único mes.
class Budget {
  private constructor(
    private readonly _id: BudgetId,
    private readonly _familyId: FamilyId,
    private readonly _categoryId: CategoryId,
    private readonly _period: Period,
    private _limitAmount: Money,
  ) {}

  get id(): BudgetId {
    return this._id;
  }

  get familyId(): FamilyId {
    return this._familyId;
  }

  get categoryId(): CategoryId {
    return this._categoryId;
  }

  get period(): Period {
    return this._period;
  }

  get limitAmount(): Money {
    return this._limitAmount;
  }

  static create(
    familyId: FamilyId,
    categoryId: CategoryId,
    period: Period,
    limitAmount: Money,
  ): Budget {
    Budget.ensurePositive(limitAmount);
    return new Budget(BudgetId.generate(), familyId, categoryId, period, limitAmount);
  }

  static reconstitute(props: {
    id: string;
    familyId: string;
    categoryId: string;
    period: string;
    amount: number;
    currency: string;
  }): Budget {
    return new Budget(
      BudgetId.of(props.id),
      FamilyId.of(props.familyId),
      CategoryId.of(props.categoryId),
      Period.of(Number(props.period.slice(0, 4)), Number(props.period.slice(5, 7))),
      Money.of(props.amount, Currency.of(props.currency)),
    );
  }

  changeLimitAmount(limitAmount: Money): void {
    Budget.ensurePositive(limitAmount);
    if (!this._limitAmount.currency.equals(limitAmount.currency)) {
      throw new CurrencyMismatchError(
        this._limitAmount.currency.toString(),
        limitAmount.currency.toString(),
      );
    }
    this._limitAmount = limitAmount;
  }

  private static ensurePositive(amount: Money): void {
    if (!amount.isPositive()) {
      throw new InvalidBudgetAmountError();
    }
  }
}

export { Budget };
