// src/contexts/financial-tracking/infrastructure/http/financial-tracking.routes.ts
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import { toMoneyDto } from "../../../../platform/http/money.dto.js";
import { Currency } from "../../../../shared-kernel/domain/currency.js";
import { Money } from "../../../../shared-kernel/domain/money.js";
import type { GetFamilyDefaultCurrencyQuery } from "../../../family-access/application/queries/get-family-default-currency.query.js";
import { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import { Role } from "../../../family-access/domain/value-objects/role.js";
import type { AddTagToCategoryUseCase } from "../../application/commands/add-tag-to-category.usecase.js";
import type { CreateCategoryUseCase } from "../../application/commands/create-category.usecase.js";
import type { CreateFinancialItemUseCase } from "../../application/commands/create-financial-item.usecase.js";
import type { CreatePaymentMethodUseCase } from "../../application/commands/create-payment-method.usecase.js";
import type { DeleteCategoryUseCase } from "../../application/commands/delete-category.usecase.js";
import type { DeleteFinancialItemUseCase } from "../../application/commands/delete-financial-item.usecase.js";
import type { DeletePaymentMethodUseCase } from "../../application/commands/delete-payment-method.usecase.js";
import type { DeleteTagUseCase } from "../../application/commands/delete-tag.usecase.js";
import type { DeprecateCategoryUseCase } from "../../application/commands/deprecate-category.usecase.js";
import type { DeprecatePaymentMethodUseCase } from "../../application/commands/deprecate-payment-method.usecase.js";
import type { DeprecateTagUseCase } from "../../application/commands/deprecate-tag.usecase.js";
import type { ReactivateCategoryUseCase } from "../../application/commands/reactivate-category.usecase.js";
import type { ReactivatePaymentMethodUseCase } from "../../application/commands/reactivate-payment-method.usecase.js";
import type { ReactivateTagUseCase } from "../../application/commands/reactivate-tag.usecase.js";
import type { ReclassifyFinancialItemUseCase } from "../../application/commands/reclassify-financial-item.usecase.js";
import type { RenamePaymentMethodUseCase } from "../../application/commands/rename-payment-method.usecase.js";
import type { RenameTagUseCase } from "../../application/commands/rename-tag.usecase.js";
import type { ReorderCategoriesUseCase } from "../../application/commands/reorder-categories.usecase.js";
import type { ReorderCategoryTagsUseCase } from "../../application/commands/reorder-category-tags.usecase.js";
import type { SetDefaultPaymentMethodUseCase } from "../../application/commands/set-default-payment-method.usecase.js";
import type { UpdateCategoryUseCase } from "../../application/commands/update-category.usecase.js";
import type { UpdateFinancialItemUseCase } from "../../application/commands/update-financial-item.usecase.js";
import type { GetCategoriesQuery } from "../../application/queries/get-categories.query.js";
import type { GetDefaultPaymentMethodQuery } from "../../application/queries/get-default-payment-method.query.js";
import type { GetFinancialItemQuery } from "../../application/queries/get-financial-item.query.js";
import {
  type GetFinancialItemsQuery,
  toFinancialItemDTO,
} from "../../application/queries/get-financial-items.query.js";
import type { GetPaymentMethodsQuery } from "../../application/queries/get-payment-methods.query.js";
import type { GetTransferLinksQuery } from "../../application/queries/get-transfer-links.query.js";
import { FinancialItemNotFoundError } from "../../domain/errors/financial-item-not-found.error.js";
import { CategoryColor } from "../../domain/value-objects/category-color.js";
import { CategoryIcon } from "../../domain/value-objects/category-icon.js";
import { CategoryId } from "../../domain/value-objects/category-id.js";
import { CategoryName } from "../../domain/value-objects/category-name.js";
import { CategoryStatus } from "../../domain/value-objects/category-status.js";
import { FinancialItemId } from "../../domain/value-objects/financial-item-id.js";
import { FinancialItemType } from "../../domain/value-objects/financial-item-type.js";
import { Note } from "../../domain/value-objects/note.js";
import { PaymentMethodId } from "../../domain/value-objects/payment-method-id.js";
import { PaymentMethodName } from "../../domain/value-objects/payment-method-name.js";
import { TagId } from "../../domain/value-objects/tag-id.js";
import { TagName } from "../../domain/value-objects/tag-name.js";
import { Title } from "../../domain/value-objects/title.js";
import { TransactionDate } from "../../domain/value-objects/transaction-date.js";
import { serializeFinancialItem } from "./financial-item.dto.js";

interface FinancialTrackingRoutesDependencies {
  authenticate: preHandlerHookHandler;
  requireFamilyMembership: (minRole?: Role) => preHandlerHookHandler;
  addTagToCategoryUseCase: AddTagToCategoryUseCase;
  createPaymentMethodUseCase: CreatePaymentMethodUseCase;
  deletePaymentMethodUseCase: DeletePaymentMethodUseCase;
  deprecatePaymentMethodUseCase: DeprecatePaymentMethodUseCase;
  reactivatePaymentMethodUseCase: ReactivatePaymentMethodUseCase;
  createCategoryUseCase: CreateCategoryUseCase;
  createFinancialItemUseCase: CreateFinancialItemUseCase;
  deleteCategoryUseCase: DeleteCategoryUseCase;
  deleteFinancialItemUseCase: DeleteFinancialItemUseCase;
  deleteTagUseCase: DeleteTagUseCase;
  deprecateCategoryUseCase: DeprecateCategoryUseCase;
  deprecateTagUseCase: DeprecateTagUseCase;
  getCategoriesQuery: GetCategoriesQuery;
  getFinancialItemQuery: GetFinancialItemQuery;
  getFinancialItemsQuery: GetFinancialItemsQuery;
  getTransferLinksQuery: GetTransferLinksQuery;
  getPaymentMethodsQuery: GetPaymentMethodsQuery;
  getDefaultPaymentMethodQuery: GetDefaultPaymentMethodQuery;
  updateCategoryUseCase: UpdateCategoryUseCase;
  renameTagUseCase: RenameTagUseCase;
  reclassifyFinancialItemUseCase: ReclassifyFinancialItemUseCase;
  reactivateCategoryUseCase: ReactivateCategoryUseCase;
  reactivateTagUseCase: ReactivateTagUseCase;
  reorderCategoriesUseCase: ReorderCategoriesUseCase;
  reorderCategoryTagsUseCase: ReorderCategoryTagsUseCase;
  renamePaymentMethodUseCase: RenamePaymentMethodUseCase;
  setDefaultPaymentMethodUseCase: SetDefaultPaymentMethodUseCase;
  updateFinancialItemUseCase: UpdateFinancialItemUseCase;
  getFamilyDefaultCurrencyQuery: GetFamilyDefaultCurrencyQuery;
}

function registerFinancialTrackingRoutes(
  app: FastifyInstance,
  deps: FinancialTrackingRoutesDependencies,
): void {
  app.post(
    "/families/:familyId/payment-methods",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: {
          type: "object",
          required: ["familyId"],
          properties: { familyId: { type: "string", minLength: 1 } },
        },
        body: {
          type: "object",
          required: ["name"],
          properties: { name: { type: "string", minLength: 1 } },
        },
      },
    },
    async (request, reply) => {
      const { familyId } = request.params as { familyId: string };
      const { name } = request.body as { name: string };
      const paymentMethod = await deps.createPaymentMethodUseCase.execute({
        familyId: FamilyId.of(familyId),
        requestedBy: request.userId,
        name: PaymentMethodName.of(name),
      });
      return reply.code(201).send(serializePaymentMethod(paymentMethod));
    },
  );

  app.get(
    "/families/:familyId/payment-methods",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: {
          type: "object",
          required: ["familyId"],
          properties: { familyId: { type: "string", minLength: 1 } },
        },
        querystring: {
          type: "object",
          properties: { includeDeprecated: { type: "boolean", default: false } },
        },
      },
    },
    async (request) => {
      const { familyId } = request.params as { familyId: string };
      const { includeDeprecated } = request.query as { includeDeprecated?: boolean };
      const methods = await deps.getPaymentMethodsQuery.execute({
        familyId: FamilyId.of(familyId),
        ...(includeDeprecated === undefined ? {} : { includeDeprecated }),
      });
      return methods.map(serializePaymentMethodDTO);
    },
  );

  app.patch(
    "/families/:familyId/payment-methods/:paymentMethodId",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: {
          type: "object",
          required: ["familyId", "paymentMethodId"],
          properties: {
            familyId: { type: "string", minLength: 1 },
            paymentMethodId: { type: "string", minLength: 1 },
          },
        },
        body: {
          type: "object",
          required: ["name"],
          properties: { name: { type: "string", minLength: 1 } },
        },
      },
    },
    async (request) => {
      const { familyId, paymentMethodId } = request.params as {
        familyId: string;
        paymentMethodId: string;
      };
      const { name } = request.body as { name: string };
      const method = await deps.renamePaymentMethodUseCase.execute({
        familyId: FamilyId.of(familyId),
        requestedBy: request.userId,
        paymentMethodId: PaymentMethodId.of(paymentMethodId),
        newName: PaymentMethodName.of(name),
      });
      return serializePaymentMethod(method);
    },
  );

  app.post(
    "/families/:familyId/payment-methods/:paymentMethodId/deprecate",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: {
          type: "object",
          required: ["familyId", "paymentMethodId"],
          properties: {
            familyId: { type: "string", minLength: 1 },
            paymentMethodId: { type: "string", minLength: 1 },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId, paymentMethodId } = request.params as {
        familyId: string;
        paymentMethodId: string;
      };
      await deps.deprecatePaymentMethodUseCase.execute({
        familyId: FamilyId.of(familyId),
        requestedBy: request.userId,
        paymentMethodId: PaymentMethodId.of(paymentMethodId),
      });
      return reply.code(204).send();
    },
  );

  app.post(
    "/families/:familyId/payment-methods/:paymentMethodId/reactivate",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: {
          type: "object",
          required: ["familyId", "paymentMethodId"],
          properties: {
            familyId: { type: "string", minLength: 1 },
            paymentMethodId: { type: "string", minLength: 1 },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId, paymentMethodId } = request.params as {
        familyId: string;
        paymentMethodId: string;
      };
      await deps.reactivatePaymentMethodUseCase.execute({
        familyId: FamilyId.of(familyId),
        requestedBy: request.userId,
        paymentMethodId: PaymentMethodId.of(paymentMethodId),
      });
      return reply.code(204).send();
    },
  );

  app.delete(
    "/families/:familyId/payment-methods/:paymentMethodId",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: {
          type: "object",
          required: ["familyId", "paymentMethodId"],
          properties: {
            familyId: { type: "string", minLength: 1 },
            paymentMethodId: { type: "string", minLength: 1 },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId, paymentMethodId } = request.params as {
        familyId: string;
        paymentMethodId: string;
      };
      await deps.deletePaymentMethodUseCase.execute({
        familyId: FamilyId.of(familyId),
        requestedBy: request.userId,
        paymentMethodId: PaymentMethodId.of(paymentMethodId),
      });
      return reply.code(204).send();
    },
  );

  app.get(
    "/families/:familyId/me/default-payment-method",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: {
          type: "object",
          required: ["familyId"],
          properties: { familyId: { type: "string", minLength: 1 } },
        },
      },
    },
    async (request) => {
      const { familyId } = request.params as { familyId: string };
      const paymentMethod = await deps.getDefaultPaymentMethodQuery.execute({
        familyId: FamilyId.of(familyId),
        userId: request.userId,
      });
      return {
        paymentMethodId: paymentMethod?.id.toString() ?? null,
        paymentMethod: paymentMethod ? serializePaymentMethodDTO(paymentMethod) : null,
      };
    },
  );

  app.put(
    "/families/:familyId/me/default-payment-method",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: {
          type: "object",
          required: ["familyId"],
          properties: { familyId: { type: "string", minLength: 1 } },
        },
        body: {
          type: "object",
          required: ["paymentMethodId"],
          properties: { paymentMethodId: { type: "string", minLength: 1 } },
        },
      },
    },
    async (request, reply) => {
      const { familyId } = request.params as { familyId: string };
      const { paymentMethodId } = request.body as { paymentMethodId: string };
      await deps.setDefaultPaymentMethodUseCase.execute({
        familyId: FamilyId.of(familyId),
        userId: request.userId,
        paymentMethodId: PaymentMethodId.of(paymentMethodId),
      });
      return reply.code(204).send();
    },
  );

  app.post(
    "/families/:familyId/categories",
    {
      preHandler: [deps.authenticate],
      schema: {
        params: {
          type: "object",
          required: ["familyId"],
          properties: { familyId: { type: "string", minLength: 1 } },
        },
        body: {
          type: "object",
          required: ["type", "name"],
          properties: {
            type: { type: "string", enum: ["EXPENSE", "INCOME"] },
            name: { type: "string", minLength: 1 },
            icon: { type: "string", minLength: 1 },
            color: { type: "string", minLength: 1 },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId } = request.params as { familyId: string };
      const { type, name, icon, color } = request.body as {
        type: "EXPENSE" | "INCOME";
        name: string;
        icon?: string;
        color?: string;
      };
      const category = await deps.createCategoryUseCase.execute({
        familyId: FamilyId.of(familyId),
        requestedBy: request.userId,
        type: type === "INCOME" ? FinancialItemType.Income : FinancialItemType.Expense,
        name: CategoryName.of(name),
        ...(icon === undefined ? {} : { icon: CategoryIcon.of(icon) }),
        ...(color === undefined ? {} : { color: CategoryColor.of(color) }),
      });

      return reply.code(201).send({
        id: category.id.toString(),
        type: category.type,
        name: category.name.toString(),
        icon: category.icon?.toString() ?? null,
        color: category.color?.toString() ?? null,
        status: CategoryStatus.Active,
        deprecatedAt: null,
        displayOrder: category.displayOrder,
      });
    },
  );

  app.post(
    "/families/:familyId/items",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: {
          type: "object",
          required: ["familyId"],
          properties: { familyId: { type: "string", minLength: 1 } },
        },
        body: {
          type: "object",
          required: ["amount", "categoryId", "title", "occurredOn"],
          properties: {
            amount: { type: "integer", minimum: 1 },
            currency: { type: "string", minLength: 1 },
            categoryId: { type: "string", minLength: 1 },
            paymentMethodId: { type: "string", minLength: 1 },
            tagId: { type: "string", minLength: 1 },
            title: { type: "string", minLength: 1 },
            note: { type: "string" },
            occurredOn: {
              type: "string",
              oneOf: [{ format: "date-time" }, { format: "date" }],
            },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId } = request.params as { familyId: string };
      const { amount, currency, categoryId, paymentMethodId, tagId, title, note, occurredOn } =
        request.body as {
          amount: number;
          currency?: string;
          categoryId: string;
          paymentMethodId?: string;
          tagId?: string;
          title: string;
          note?: string;
          occurredOn: string;
        };
      const parsedFamilyId = FamilyId.of(familyId);
      const resolvedCurrency = currency
        ? Currency.of(currency)
        : await deps.getFamilyDefaultCurrencyQuery.execute({ familyId: parsedFamilyId });
      const item = await deps.createFinancialItemUseCase.execute({
        familyId: parsedFamilyId,
        recordedBy: request.userId,
        amount: Money.of(amount, resolvedCurrency),
        categoryId: CategoryId.of(categoryId),
        ...(paymentMethodId ? { paymentMethodId: PaymentMethodId.of(paymentMethodId) } : {}),
        tagId: tagId ? TagId.of(tagId) : null,
        title: Title.of(title),
        occurredOn: TransactionDate.of(new Date(occurredOn)),
        ...(note === undefined ? {} : { note: Note.of(note) }),
      });

      return reply.code(201).send({
        id: item.id.toString(),
        type: item.type,
        amount: toMoneyDto(item.amount),
        categoryId: item.categoryAssignment.categoryId.toString(),
        tagId: item.categoryAssignment.tagId?.toString() ?? null,
        paymentMethodId: item.paymentMethodId.toString(),
        title: item.title.toString(),
        note: item.note?.toString() ?? null,
        occurredOn: item.occurredOn.value.toISOString(),
      });
    },
  );

  app.get(
    "/families/:familyId/items",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: {
          type: "object",
          required: ["familyId"],
          properties: { familyId: { type: "string", minLength: 1 } },
        },
        querystring: {
          type: "object",
          properties: {
            from: {
              type: "string",
              oneOf: [{ format: "date-time" }, { format: "date" }],
            },
            to: {
              type: "string",
              oneOf: [{ format: "date-time" }, { format: "date" }],
            },
            categoryId: { type: "string", minLength: 1 },
            tagId: { type: "string", minLength: 1 },
            type: { type: "string", enum: ["EXPENSE", "INCOME"] },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId } = request.params as { familyId: string };
      const { from, to, categoryId, tagId, type } = request.query as {
        from?: string;
        to?: string;
        categoryId?: string;
        tagId?: string;
        type?: "EXPENSE" | "INCOME";
      };
      const items = await deps.getFinancialItemsQuery.execute({
        familyId: FamilyId.of(familyId),
        ...(from ? { from: new Date(from) } : {}),
        ...(to ? { to: new Date(to) } : {}),
        ...(categoryId ? { categoryId: CategoryId.of(categoryId) } : {}),
        ...(tagId ? { tagId: TagId.of(tagId) } : {}),
        ...(type
          ? { type: type === "INCOME" ? FinancialItemType.Income : FinancialItemType.Expense }
          : {}),
      });

      const links = await deps.getTransferLinksQuery.execute({ items, viewerId: request.userId });

      return reply
        .code(200)
        .send(items.map((item) => serializeFinancialItem(item, links.get(item.id.toString()))));
    },
  );

  app.get(
    "/families/:familyId/items/:itemId",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: {
          type: "object",
          required: ["familyId", "itemId"],
          properties: {
            familyId: { type: "string", minLength: 1 },
            itemId: { type: "string", minLength: 1 },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId, itemId } = request.params as { familyId: string; itemId: string };
      const item = await deps.getFinancialItemQuery.execute({
        familyId: FamilyId.of(familyId),
        itemId: FinancialItemId.of(itemId),
      });
      if (!item) throw new FinancialItemNotFoundError(itemId);

      const dto = toFinancialItemDTO(item);
      const links = await deps.getTransferLinksQuery.execute({
        items: [dto],
        viewerId: request.userId,
      });
      return reply.code(200).send(serializeFinancialItem(dto, links.get(dto.id.toString())));
    },
  );

  app.patch(
    "/families/:familyId/items/:itemId",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: {
          type: "object",
          required: ["familyId", "itemId"],
          properties: {
            familyId: { type: "string", minLength: 1 },
            itemId: { type: "string", minLength: 1 },
          },
        },
        body: {
          type: "object",
          minProperties: 1,
          additionalProperties: false,
          properties: {
            amount: { type: "integer", minimum: 1 },
            currency: { type: "string", minLength: 1 },
            occurredOn: {
              type: "string",
              oneOf: [{ format: "date-time" }, { format: "date" }],
            },
            title: { type: "string", minLength: 1 },
            note: { type: ["string", "null"] },
            paymentMethodId: { type: "string", minLength: 1 },
          },
          allOf: [
            { not: { required: ["categoryId"] } },
            { not: { required: ["tagId"] } },
            { not: { required: ["type"] } },
          ],
        },
      },
    },
    async (request, reply) => {
      const { familyId, itemId } = request.params as { familyId: string; itemId: string };
      const { amount, currency, occurredOn, title, note, paymentMethodId } = request.body as {
        amount?: number;
        currency?: string;
        occurredOn?: string;
        title?: string;
        note?: string | null;
        paymentMethodId?: string;
      };
      const item = await deps.updateFinancialItemUseCase.execute({
        familyId: FamilyId.of(familyId),
        itemId: FinancialItemId.of(itemId),
        ...(amount === undefined || currency === undefined
          ? {}
          : { amount: Money.of(amount, Currency.of(currency)) }),
        ...(occurredOn === undefined
          ? {}
          : { occurredOn: TransactionDate.of(new Date(occurredOn)) }),
        ...(title === undefined ? {} : { title: Title.of(title) }),
        ...(note === undefined ? {} : { note: note === null ? null : Note.of(note) }),
        ...(paymentMethodId === undefined
          ? {}
          : { paymentMethodId: PaymentMethodId.of(paymentMethodId) }),
      });

      return reply.code(200).send({
        id: item.id.toString(),
        type: item.type,
        amount: toMoneyDto(item.amount),
        categoryId: item.categoryAssignment.categoryId.toString(),
        tagId: item.categoryAssignment.tagId?.toString() ?? null,
        paymentMethodId: item.paymentMethodId.toString(),
        title: item.title.toString(),
        note: item.note?.toString() ?? null,
        occurredOn: item.occurredOn.value.toISOString(),
        createdAt: item.createdAt.toISOString(),
      });
    },
  );

  app.patch(
    "/families/:familyId/items/:itemId/category",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: {
          type: "object",
          required: ["familyId", "itemId"],
          properties: {
            familyId: { type: "string", minLength: 1 },
            itemId: { type: "string", minLength: 1 },
          },
        },
        body: {
          type: "object",
          required: ["newCategoryId"],
          additionalProperties: false,
          properties: {
            newCategoryId: { type: "string", minLength: 1 },
            newTagId: { type: ["string", "null"], minLength: 1 },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId, itemId } = request.params as { familyId: string; itemId: string };
      const { newCategoryId, newTagId } = request.body as {
        newCategoryId: string;
        newTagId?: string | null;
      };
      const item = await deps.reclassifyFinancialItemUseCase.execute({
        familyId: FamilyId.of(familyId),
        itemId: FinancialItemId.of(itemId),
        newCategoryId: CategoryId.of(newCategoryId),
        newTagId: newTagId ? TagId.of(newTagId) : null,
      });

      return reply.code(200).send({
        id: item.id.toString(),
        type: item.type,
        amount: toMoneyDto(item.amount),
        categoryId: item.categoryAssignment.categoryId.toString(),
        tagId: item.categoryAssignment.tagId?.toString() ?? null,
        title: item.title.toString(),
        note: item.note?.toString() ?? null,
        occurredOn: item.occurredOn.value.toISOString(),
        createdAt: item.createdAt.toISOString(),
      });
    },
  );

  app.delete(
    "/families/:familyId/items/:itemId",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: {
          type: "object",
          required: ["familyId", "itemId"],
          properties: {
            familyId: { type: "string", minLength: 1 },
            itemId: { type: "string", minLength: 1 },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId, itemId } = request.params as { familyId: string; itemId: string };

      await deps.deleteFinancialItemUseCase.execute({
        familyId: FamilyId.of(familyId),
        itemId: FinancialItemId.of(itemId),
      });

      return reply.code(204).send();
    },
  );

  app.patch(
    "/families/:familyId/categories/:categoryId",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership(Role.owner())],
      schema: {
        params: {
          type: "object",
          required: ["familyId", "categoryId"],
          properties: {
            familyId: { type: "string", minLength: 1 },
            categoryId: { type: "string", minLength: 1 },
          },
        },
        body: {
          type: "object",
          anyOf: [{ required: ["newName"] }, { required: ["newIcon"] }, { required: ["newColor"] }],
          properties: {
            newName: { type: "string", minLength: 1 },
            newIcon: {
              type: ["string", "null"],
              minLength: 1,
            },
            newColor: {
              type: ["string", "null"],
              minLength: 1,
            },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId, categoryId } = request.params as { familyId: string; categoryId: string };
      const { newName, newIcon, newColor } = request.body as {
        newName?: string;
        newIcon?: string | null;
        newColor?: string | null;
      };
      const category = await deps.updateCategoryUseCase.execute({
        familyId: FamilyId.of(familyId),
        requestedBy: request.userId,
        categoryId: CategoryId.of(categoryId),
        ...(newName === undefined ? {} : { newName: CategoryName.of(newName) }),
        ...(newIcon === undefined
          ? {}
          : { newIcon: newIcon === null ? null : CategoryIcon.of(newIcon) }),
        ...(newColor === undefined
          ? {}
          : { newColor: newColor === null ? null : CategoryColor.of(newColor) }),
      });

      return reply.code(200).send({
        id: category.id.toString(),
        name: category.name.toString(),
        icon: category.icon?.toString() ?? null,
        color: category.color?.toString() ?? null,
        status: category.status,
      });
    },
  );

  app.post(
    "/families/:familyId/categories/:categoryId/deprecate",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership(Role.owner())],
      schema: {
        params: {
          type: "object",
          required: ["familyId", "categoryId"],
          properties: {
            familyId: { type: "string", minLength: 1 },
            categoryId: { type: "string", minLength: 1 },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId, categoryId } = request.params as { familyId: string; categoryId: string };

      await deps.deprecateCategoryUseCase.execute({
        familyId: FamilyId.of(familyId),
        requestedBy: request.userId,
        categoryId: CategoryId.of(categoryId),
      });

      return reply.code(204).send();
    },
  );

  app.post(
    "/families/:familyId/categories/:categoryId/reactivate",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership(Role.owner())],
      schema: {
        params: {
          type: "object",
          required: ["familyId", "categoryId"],
          properties: {
            familyId: { type: "string", minLength: 1 },
            categoryId: { type: "string", minLength: 1 },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId, categoryId } = request.params as { familyId: string; categoryId: string };

      await deps.reactivateCategoryUseCase.execute({
        familyId: FamilyId.of(familyId),
        requestedBy: request.userId,
        categoryId: CategoryId.of(categoryId),
      });

      return reply.code(204).send();
    },
  );

  app.post(
    "/families/:familyId/categories/:categoryId/tags/:tagId/reactivate",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership(Role.owner())],
      schema: {
        params: {
          type: "object",
          required: ["familyId", "categoryId", "tagId"],
          properties: {
            familyId: { type: "string", minLength: 1 },
            categoryId: { type: "string", minLength: 1 },
            tagId: { type: "string", minLength: 1 },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId, categoryId, tagId } = request.params as {
        familyId: string;
        categoryId: string;
        tagId: string;
      };

      await deps.reactivateTagUseCase.execute({
        familyId: FamilyId.of(familyId),
        requestedBy: request.userId,
        categoryId: CategoryId.of(categoryId),
        tagId: TagId.of(tagId),
      });

      return reply.code(204).send();
    },
  );

  app.put(
    "/families/:familyId/categories/order",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership(Role.owner())],
      schema: {
        params: {
          type: "object",
          required: ["familyId"],
          properties: { familyId: { type: "string", minLength: 1 } },
        },
        body: {
          type: "object",
          required: ["orderedCategoryIds"],
          properties: {
            orderedCategoryIds: {
              type: "array",
              items: { type: "string", minLength: 1 },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId } = request.params as { familyId: string };
      const { orderedCategoryIds } = request.body as { orderedCategoryIds: string[] };

      await deps.reorderCategoriesUseCase.execute({
        familyId: FamilyId.of(familyId),
        requestedBy: request.userId,
        orderedCategoryIds: orderedCategoryIds.map((id) => CategoryId.of(id)),
      });

      return reply.code(204).send();
    },
  );

  app.delete(
    "/families/:familyId/categories/:categoryId",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership(Role.owner())],
      schema: {
        params: {
          type: "object",
          required: ["familyId", "categoryId"],
          properties: {
            familyId: { type: "string", minLength: 1 },
            categoryId: { type: "string", minLength: 1 },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId, categoryId } = request.params as { familyId: string; categoryId: string };

      await deps.deleteCategoryUseCase.execute({
        familyId: FamilyId.of(familyId),
        requestedBy: request.userId,
        categoryId: CategoryId.of(categoryId),
      });

      return reply.code(204).send();
    },
  );

  app.delete(
    "/families/:familyId/categories/:categoryId/tags/:tagId",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership(Role.owner())],
      schema: {
        params: {
          type: "object",
          required: ["familyId", "categoryId", "tagId"],
          properties: {
            familyId: { type: "string", minLength: 1 },
            categoryId: { type: "string", minLength: 1 },
            tagId: { type: "string", minLength: 1 },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId, categoryId, tagId } = request.params as {
        familyId: string;
        categoryId: string;
        tagId: string;
      };

      await deps.deleteTagUseCase.execute({
        familyId: FamilyId.of(familyId),
        requestedBy: request.userId,
        categoryId: CategoryId.of(categoryId),
        tagId: TagId.of(tagId),
      });

      return reply.code(204).send();
    },
  );

  app.post(
    "/families/:familyId/categories/:categoryId/tags/:tagId/deprecate",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership(Role.owner())],
      schema: {
        params: {
          type: "object",
          required: ["familyId", "categoryId", "tagId"],
          properties: {
            familyId: { type: "string", minLength: 1 },
            categoryId: { type: "string", minLength: 1 },
            tagId: { type: "string", minLength: 1 },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId, categoryId, tagId } = request.params as {
        familyId: string;
        categoryId: string;
        tagId: string;
      };

      await deps.deprecateTagUseCase.execute({
        familyId: FamilyId.of(familyId),
        requestedBy: request.userId,
        categoryId: CategoryId.of(categoryId),
        tagId: TagId.of(tagId),
      });

      return reply.code(204).send();
    },
  );

  app.patch(
    "/families/:familyId/categories/:categoryId/tags/:tagId",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership(Role.owner())],
      schema: {
        params: {
          type: "object",
          required: ["familyId", "categoryId", "tagId"],
          properties: {
            familyId: { type: "string", minLength: 1 },
            categoryId: { type: "string", minLength: 1 },
            tagId: { type: "string", minLength: 1 },
          },
        },
        body: {
          type: "object",
          required: ["name"],
          properties: { name: { type: "string", minLength: 1 } },
        },
      },
    },
    async (request, reply) => {
      const { familyId, categoryId, tagId } = request.params as {
        familyId: string;
        categoryId: string;
        tagId: string;
      };
      const { name } = request.body as { name: string };
      const category = await deps.renameTagUseCase.execute({
        familyId: FamilyId.of(familyId),
        requestedBy: request.userId,
        categoryId: CategoryId.of(categoryId),
        tagId: TagId.of(tagId),
        newName: TagName.of(name),
      });
      const tag = category.tags.find((currentTag) => currentTag.id.equals(TagId.of(tagId)));
      if (!tag) throw new Error("Unreachable: renamed tag is part of the category");

      return reply.code(200).send({
        id: tag.id.toString(),
        name: tag.name.toString(),
        status: tag.status,
        displayOrder: tag.displayOrder,
      });
    },
  );

  app.put(
    "/families/:familyId/categories/:categoryId/tags/order",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership(Role.owner())],
      schema: {
        params: {
          type: "object",
          required: ["familyId", "categoryId"],
          properties: {
            familyId: { type: "string", minLength: 1 },
            categoryId: { type: "string", minLength: 1 },
          },
        },
        body: {
          type: "object",
          required: ["orderedTagIds"],
          properties: {
            orderedTagIds: {
              type: "array",
              items: { type: "string", minLength: 1 },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId, categoryId } = request.params as { familyId: string; categoryId: string };
      const { orderedTagIds } = request.body as { orderedTagIds: string[] };

      await deps.reorderCategoryTagsUseCase.execute({
        familyId: FamilyId.of(familyId),
        categoryId: CategoryId.of(categoryId),
        orderedTagIds: orderedTagIds.map((tagId) => TagId.of(tagId)),
      });

      return reply.code(204).send();
    },
  );

  app.get(
    "/families/:familyId/categories",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: {
          type: "object",
          required: ["familyId"],
          properties: { familyId: { type: "string", minLength: 1 } },
        },
        querystring: {
          type: "object",
          properties: {
            type: { type: "string", enum: ["EXPENSE", "INCOME"] },
            includeDeprecated: { type: "boolean" },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId } = request.params as { familyId: string };
      const { type, includeDeprecated } = request.query as {
        type?: "EXPENSE" | "INCOME";
        includeDeprecated?: boolean;
      };
      const categories = await deps.getCategoriesQuery.execute({
        familyId: FamilyId.of(familyId),
        ...(type
          ? { type: type === "INCOME" ? FinancialItemType.Income : FinancialItemType.Expense }
          : {}),
        ...(includeDeprecated === undefined ? {} : { includeDeprecated }),
      });

      return reply.code(200).send(
        categories.map((category) => ({
          id: category.id.toString(),
          type: category.type,
          name: category.name.toString(),
          icon: category.icon?.toString() ?? null,
          color: category.color?.toString() ?? null,
          status: category.status,
          deprecatedAt: category.deprecatedAt?.toISOString() ?? null,
          displayOrder: category.displayOrder,
          tags: category.tags.map((tag) => ({
            id: tag.id.toString(),
            name: tag.name.toString(),
            status: tag.status,
            displayOrder: tag.displayOrder,
          })),
        })),
      );
    },
  );

  app.post(
    "/families/:familyId/categories/:categoryId/tags",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership(Role.owner())],
      schema: {
        params: {
          type: "object",
          required: ["familyId", "categoryId"],
          properties: {
            familyId: { type: "string", minLength: 1 },
            categoryId: { type: "string", minLength: 1 },
          },
        },
        body: {
          type: "object",
          required: ["name"],
          properties: { name: { type: "string", minLength: 1 } },
        },
      },
    },
    async (request, reply) => {
      const { familyId, categoryId } = request.params as { familyId: string; categoryId: string };
      const { name } = request.body as { name: string };
      const category = await deps.addTagToCategoryUseCase.execute({
        familyId: FamilyId.of(familyId),
        categoryId: CategoryId.of(categoryId),
        tagName: TagName.of(name),
      });
      const tag = category.tags.at(-1);
      if (!tag) throw new Error("Unreachable: tag was just added to the category");

      return reply.code(201).send({
        id: tag.id.toString(),
        name: tag.name.toString(),
        status: tag.status,
        displayOrder: tag.displayOrder,
      });
    },
  );
}

function serializePaymentMethod(paymentMethod: {
  id: PaymentMethodId;
  familyId: FamilyId;
  name: PaymentMethodName;
  status: string;
}) {
  return {
    id: paymentMethod.id.toString(),
    familyId: paymentMethod.familyId.toString(),
    name: paymentMethod.name.toString(),
    status: paymentMethod.status,
  };
}

function serializePaymentMethodDTO(paymentMethod: {
  id: PaymentMethodId;
  familyId: FamilyId;
  name: PaymentMethodName;
  status: string;
}) {
  return serializePaymentMethod(paymentMethod);
}

export type { FinancialTrackingRoutesDependencies };
export { registerFinancialTrackingRoutes };
