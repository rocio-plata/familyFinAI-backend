import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FamilyId } from "../../../../../../src/contexts/family-access/domain/value-objects/family-id.js";
import { UserId } from "../../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { FinancialItem } from "../../../../../../src/contexts/financial-tracking/domain/entities/financial-item.js";
import { CannotReclassifyAcrossTypesError } from "../../../../../../src/contexts/financial-tracking/domain/errors/cannot-reclassify-across-types.error.js";
import { ItemOccurredOnChanged } from "../../../../../../src/contexts/financial-tracking/domain/events/item-occurred-on-changed.event.js";
import { CategoryAssignment } from "../../../../../../src/contexts/financial-tracking/domain/value-objects/category-assignment.js";
import { CategoryId } from "../../../../../../src/contexts/financial-tracking/domain/value-objects/category-id.js";
import { FinancialItemType } from "../../../../../../src/contexts/financial-tracking/domain/value-objects/financial-item-type.js";
import { Note } from "../../../../../../src/contexts/financial-tracking/domain/value-objects/note.js";
import { PaymentMethodId } from "../../../../../../src/contexts/financial-tracking/domain/value-objects/payment-method-id.js";
import { Title } from "../../../../../../src/contexts/financial-tracking/domain/value-objects/title.js";
import { TransactionDate } from "../../../../../../src/contexts/financial-tracking/domain/value-objects/transaction-date.js";
import { Currency } from "../../../../../../src/shared-kernel/domain/currency.js";
import { Money } from "../../../../../../src/shared-kernel/domain/money.js";

describe("FinancialItem", () => {
  const clp = Currency.of("CLP");
  const yesterday = new Date(Date.now() - 86_400_000);

  function makeProps() {
    return {
      familyId: FamilyId.generate(),
      recordedBy: UserId.generate(),
      paymentMethodId: PaymentMethodId.generate(),
      amount: Money.of(10_000, clp),
      category: CategoryAssignment.of(CategoryId.generate()),
      title: Title.of("Almuerzo"),
      occurredOn: TransactionDate.of(yesterday),
    };
  }

  describe("create()", () => {
    it("crea un FinancialItem con id generado", () => {
      const item = FinancialItem.create(makeProps(), FinancialItemType.Expense);
      assert.ok(item.id);
    });

    it("asigna el resolvedType recibido como tipo del item", () => {
      assert.equal(
        FinancialItem.create(makeProps(), FinancialItemType.Expense).type,
        FinancialItemType.Expense,
      );
    });

    it("acepta resolvedType Income", () => {
      const item = FinancialItem.create(makeProps(), FinancialItemType.Income);
      assert.equal(item.type, FinancialItemType.Income);
    });

    it("la nota es null por defecto", () => {
      assert.equal(FinancialItem.create(makeProps(), FinancialItemType.Expense).note, null);
    });

    it("acepta nota opcional", () => {
      const item = FinancialItem.create(
        { ...makeProps(), note: Note.of("Con tarjeta") },
        FinancialItemType.Expense,
      );
      assert.ok(item.note !== null);
    });

    it("registra la fecha de creación", () => {
      const before = new Date();
      const item = FinancialItem.create(makeProps(), FinancialItemType.Expense);
      assert.ok(item.createdAt >= before);
    });
  });

  describe("updateOccurredOn()", () => {
    it("dispara ItemOccurredOnChanged con la fecha anterior y la nueva", () => {
      const item = FinancialItem.create(makeProps(), FinancialItemType.Expense);
      item.pullDomainEvents();
      const newDate = new Date(yesterday.getTime() - 86_400_000);

      item.updateOccurredOn(TransactionDate.of(newDate));

      const [event] = item.pullDomainEvents();
      assert.ok(event instanceof ItemOccurredOnChanged);
      assert.equal(event.previousOccurredOn, yesterday);
      assert.equal(event.occurredOn, newDate);
      assert.equal(event.amount, 10_000);
    });

    it("no dispara eventos si la fecha no cambia", () => {
      const item = FinancialItem.create(makeProps(), FinancialItemType.Expense);
      item.pullDomainEvents();

      item.updateOccurredOn(TransactionDate.of(new Date(yesterday)));

      assert.deepEqual(item.pullDomainEvents(), []);
    });
  });

  describe("reclassify()", () => {
    it("actualiza la asignación de categoría cuando el tipo coincide", () => {
      const item = FinancialItem.create(makeProps(), FinancialItemType.Expense);
      const newCategory = CategoryAssignment.of(CategoryId.generate());
      item.reclassify(newCategory, FinancialItemType.Expense);
      assert.ok(item.categoryAssignment.equals(newCategory));
    });

    it("dispara ItemReclassified", () => {
      const item = FinancialItem.create(makeProps(), FinancialItemType.Expense);
      item.pullDomainEvents();
      const newCategory = CategoryAssignment.of(CategoryId.generate());
      item.reclassify(newCategory, FinancialItemType.Expense);
      const events = item.pullDomainEvents();
      assert.equal(events.length, 1);
      assert.equal(events[0]?.eventName, "financial-tracking.item-reclassified");
    });

    it("lanza CannotReclassifyAcrossTypesError si la nueva categoría es de otro tipo", () => {
      const item = FinancialItem.create(makeProps(), FinancialItemType.Expense);
      const newCategory = CategoryAssignment.of(CategoryId.generate());
      assert.throws(
        () => item.reclassify(newCategory, FinancialItemType.Income),
        CannotReclassifyAcrossTypesError,
      );
    });

    it("no modifica la categoría cuando el tipo no coincide", () => {
      const item = FinancialItem.create(makeProps(), FinancialItemType.Expense);
      const originalCategory = item.categoryAssignment;
      const newCategory = CategoryAssignment.of(CategoryId.generate());
      assert.throws(() => item.reclassify(newCategory, FinancialItemType.Income));
      assert.ok(item.categoryAssignment.equals(originalCategory));
    });
  });

  describe("changePaymentMethod()", () => {
    it("actualiza el medio de pago", () => {
      const item = FinancialItem.create(makeProps(), FinancialItemType.Expense);
      const newPaymentMethodId = PaymentMethodId.generate();

      item.changePaymentMethod(newPaymentMethodId);

      assert.ok(item.paymentMethodId.equals(newPaymentMethodId));
    });

    it("dispara ItemPaymentMethodChanged", () => {
      const item = FinancialItem.create(makeProps(), FinancialItemType.Expense);
      item.pullDomainEvents();

      item.changePaymentMethod(PaymentMethodId.generate());

      const events = item.pullDomainEvents();
      assert.equal(events.length, 1);
      assert.equal(events[0]?.eventName, "financial-tracking.item-payment-method-changed");
    });
  });

  describe("updateAmount()", () => {
    it("actualiza el monto", () => {
      const item = FinancialItem.create(makeProps(), FinancialItemType.Expense);
      const newAmount = Money.of(20_000, clp);
      item.updateAmount(newAmount);
      assert.ok(item.amount.isGreaterThan(Money.of(15_000, clp)));
    });
  });
});
