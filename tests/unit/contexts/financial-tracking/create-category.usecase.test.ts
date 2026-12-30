// tests/unit/contexts/financial-tracking/create-category.usecase.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { GetFamilyMembershipQuery } from "../../../../src/contexts/family-access/application/queries/get-family-membership.query.js";
import { Family } from "../../../../src/contexts/family-access/domain/entities/family.js";
import type { FamilyId } from "../../../../src/contexts/family-access/domain/value-objects/family-id.js";
import { FamilyName } from "../../../../src/contexts/family-access/domain/value-objects/family-name.js";
import { Role } from "../../../../src/contexts/family-access/domain/value-objects/role.js";
import { UserId } from "../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { CreateCategoryUseCase } from "../../../../src/contexts/financial-tracking/application/commands/create-category.usecase.js";
import { Category } from "../../../../src/contexts/financial-tracking/domain/entities/category.js";
import { DuplicateCategoryNameError } from "../../../../src/contexts/financial-tracking/domain/errors/duplicate-category-name.error.js";
import { InsufficientRoleError } from "../../../../src/contexts/financial-tracking/domain/errors/insufficient-role.error.js";
import { CategoryCreated } from "../../../../src/contexts/financial-tracking/domain/events/category-created.event.js";
import { CategoryColor } from "../../../../src/contexts/financial-tracking/domain/value-objects/category-color.js";
import { CategoryIcon } from "../../../../src/contexts/financial-tracking/domain/value-objects/category-icon.js";
import { CategoryName } from "../../../../src/contexts/financial-tracking/domain/value-objects/category-name.js";
import { FinancialItemType } from "../../../../src/contexts/financial-tracking/domain/value-objects/financial-item-type.js";
import { FakeEventBus } from "../../shared/doubles/fake-event-bus.js";
import { InMemoryFamilyRepository } from "../family-access/doubles/in-memory-family.repository.js";
import { InMemoryCategoryRepository } from "./doubles/in-memory-category.repository.js";

describe("CreateCategoryUseCase", () => {
  let useCase: CreateCategoryUseCase;
  let categoryRepository: InMemoryCategoryRepository;
  let familyRepository: InMemoryFamilyRepository;
  let eventBus: FakeEventBus;
  let familyId: FamilyId;
  let ownerId: UserId;
  let memberId: UserId;

  beforeEach(async () => {
    categoryRepository = new InMemoryCategoryRepository();
    familyRepository = new InMemoryFamilyRepository();
    eventBus = new FakeEventBus();
    useCase = new CreateCategoryUseCase(
      categoryRepository,
      new GetFamilyMembershipQuery(familyRepository),
      eventBus,
    );

    ownerId = UserId.generate();
    memberId = UserId.generate();
    const family = Family.create(FamilyName.of("Familia Pérez"), ownerId);
    family.addMemberFromInvitationData(memberId, Role.member());
    family.pullDomainEvents();
    familyId = family.id;
    await familyRepository.save(family);
  });

  test("crea una categoría nueva cuando la solicita un Owner", async () => {
    const category = await useCase.execute({
      familyId,
      requestedBy: ownerId,
      type: FinancialItemType.Expense,
      name: CategoryName.of("Alimentación"),
    });

    assert.ok(category.id);
    assert.equal(category.name.toString(), "Alimentación");
  });

  test("crea y persiste una categoría con el ícono recibido", async () => {
    const icon = CategoryIcon.of("shopping_cart");

    const category = await useCase.execute({
      familyId,
      requestedBy: ownerId,
      type: FinancialItemType.Expense,
      name: CategoryName.of("Alimentación"),
      icon,
    });

    assert.ok(category.icon?.equals(icon));
    const persisted = await categoryRepository.findById(category.id);
    assert.ok(persisted?.icon?.equals(icon));
  });

  test("crea y persiste una categoría con el color recibido", async () => {
    const color = CategoryColor.of("teal_500");

    const category = await useCase.execute({
      familyId,
      requestedBy: ownerId,
      type: FinancialItemType.Expense,
      name: CategoryName.of("Alimentación"),
      color,
    });

    assert.ok(category.color?.equals(color));
    const persisted = await categoryRepository.findById(category.id);
    assert.ok(persisted?.color?.equals(color));
  });

  test("asigna el type recibido a la categoría creada", async () => {
    const category = await useCase.execute({
      familyId,
      requestedBy: ownerId,
      type: FinancialItemType.Income,
      name: CategoryName.of("Sueldo"),
    });

    assert.equal(category.type, FinancialItemType.Income);
  });

  test("persiste la categoría creada", async () => {
    const category = await useCase.execute({
      familyId,
      requestedBy: ownerId,
      type: FinancialItemType.Expense,
      name: CategoryName.of("Alimentación"),
    });

    const persisted = await categoryRepository.findById(category.id);
    assert.ok(persisted !== null);
  });

  test("dispara CategoryCreated", async () => {
    await useCase.execute({
      familyId,
      requestedBy: ownerId,
      type: FinancialItemType.Expense,
      name: CategoryName.of("Alimentación"),
    });

    assert.strictEqual(eventBus.publishedEvents.length, 1);
    assert(eventBus.publishedEvents[0] instanceof CategoryCreated);
  });

  test("rechaza un nombre duplicado (case-insensitive) en la misma familia", async () => {
    const existing = Category.create(
      familyId,
      FinancialItemType.Expense,
      CategoryName.of("Alimentación"),
    );
    categoryRepository.add(existing);

    await assert.rejects(
      () =>
        useCase.execute({
          familyId,
          requestedBy: ownerId,
          type: FinancialItemType.Expense,
          name: CategoryName.of("alimentación"),
        }),
      DuplicateCategoryNameError,
    );
  });

  test("permite el mismo nombre en categorías de distinto tipo", async () => {
    categoryRepository.add(
      Category.create(familyId, FinancialItemType.Expense, CategoryName.of("Otros")),
    );

    const income = await useCase.execute({
      familyId,
      requestedBy: ownerId,
      type: FinancialItemType.Income,
      name: CategoryName.of("otros"),
    });

    assert.equal(income.type, FinancialItemType.Income);
  });

  test("asigna como displayOrder la siguiente posición dentro del mismo tipo", async () => {
    categoryRepository.add(
      Category.create(familyId, FinancialItemType.Expense, CategoryName.of("A")),
    );
    categoryRepository.add(
      Category.create(familyId, FinancialItemType.Expense, CategoryName.of("B")),
    );
    categoryRepository.add(
      Category.create(familyId, FinancialItemType.Income, CategoryName.of("C")),
    );

    const expense = await useCase.execute({
      familyId,
      requestedBy: ownerId,
      type: FinancialItemType.Expense,
      name: CategoryName.of("D"),
    });
    const income = await useCase.execute({
      familyId,
      requestedBy: ownerId,
      type: FinancialItemType.Income,
      name: CategoryName.of("E"),
    });

    assert.equal(expense.displayOrder, 2);
    assert.equal(income.displayOrder, 1);
  });

  test("permite el mismo nombre en familias distintas", async () => {
    const otherOwnerId = UserId.generate();
    const otherFamily = Family.create(FamilyName.of("Familia González"), otherOwnerId);
    otherFamily.pullDomainEvents();
    await familyRepository.save(otherFamily);
    const existing = Category.create(
      otherFamily.id,
      FinancialItemType.Expense,
      CategoryName.of("Alimentación"),
    );
    categoryRepository.add(existing);

    const category = await useCase.execute({
      familyId,
      requestedBy: ownerId,
      type: FinancialItemType.Expense,
      name: CategoryName.of("Alimentación"),
    });
    assert.ok(category.id);
  });

  test("rechaza el mismo nombre si la categoría existente está deprecada", async () => {
    const deprecated = Category.create(
      familyId,
      FinancialItemType.Expense,
      CategoryName.of("Alimentación"),
    );
    deprecated.deprecate();
    categoryRepository.add(deprecated);

    await assert.rejects(
      () =>
        useCase.execute({
          familyId,
          requestedBy: ownerId,
          type: FinancialItemType.Expense,
          name: CategoryName.of("Alimentación"),
        }),
      DuplicateCategoryNameError,
    );
  });

  test("rechaza si quien solicita no es Owner", async () => {
    await assert.rejects(
      () =>
        useCase.execute({
          familyId,
          requestedBy: memberId,
          type: FinancialItemType.Expense,
          name: CategoryName.of("Alimentación"),
        }),
      InsufficientRoleError,
    );
  });

  test("rechaza si quien solicita no pertenece a la familia", async () => {
    await assert.rejects(
      () =>
        useCase.execute({
          familyId,
          requestedBy: UserId.generate(),
          type: FinancialItemType.Expense,
          name: CategoryName.of("Alimentación"),
        }),
      InsufficientRoleError,
    );
  });

  test("sin color recibido guarda el que toca por su posición dentro del tipo", async () => {
    const colors: string[] = [];
    for (const name of ["Uno", "Dos", "Tres"]) {
      const category = await useCase.execute({
        familyId,
        requestedBy: ownerId,
        type: FinancialItemType.Expense,
        name: CategoryName.of(name),
      });
      colors.push(category.color?.toString() ?? "sin color");
    }
    const income = await useCase.execute({
      familyId,
      requestedBy: ownerId,
      type: FinancialItemType.Income,
      name: CategoryName.of("Sueldo"),
    });

    assert.deepEqual(colors, ["sage", "amber", "slate"]);
    assert.equal(income.color?.toString(), "sage");
  });
});
