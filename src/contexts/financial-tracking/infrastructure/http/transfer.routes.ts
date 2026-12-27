// src/contexts/financial-tracking/infrastructure/http/transfer.routes.ts
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import { Currency } from "../../../../shared-kernel/domain/currency.js";
import { Money } from "../../../../shared-kernel/domain/money.js";
import { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type {
  CreateTransferUseCase,
  TransferPartInput,
} from "../../application/commands/create-transfer.usecase.js";
import type { DeleteTransferUseCase } from "../../application/commands/delete-transfer.usecase.js";
import type {
  TransferPartChange,
  UpdateTransferUseCase,
} from "../../application/commands/update-transfer.usecase.js";
import type { GetLatestTransferQuery } from "../../application/queries/get-latest-transfer.query.js";
import type { GetTransferQuery } from "../../application/queries/get-transfer.query.js";
import type { GetTransferLinksQuery } from "../../application/queries/get-transfer-links.query.js";
import { CategoryId } from "../../domain/value-objects/category-id.js";
import { Note } from "../../domain/value-objects/note.js";
import { PaymentMethodId } from "../../domain/value-objects/payment-method-id.js";
import { TagId } from "../../domain/value-objects/tag-id.js";
import { Title } from "../../domain/value-objects/title.js";
import { TransactionDate } from "../../domain/value-objects/transaction-date.js";
import { TransferDirection } from "../../domain/value-objects/transfer-direction.js";
import { TransferId } from "../../domain/value-objects/transfer-id.js";
import { serializeTransfer } from "./transfer.dto.js";

type TransferRoutesDependencies = {
  authenticate: preHandlerHookHandler;
  requireFamilyMembership: () => preHandlerHookHandler;
  createTransferUseCase: CreateTransferUseCase;
  updateTransferUseCase: UpdateTransferUseCase;
  deleteTransferUseCase: DeleteTransferUseCase;
  getTransferQuery: GetTransferQuery;
  getLatestTransferQuery: GetLatestTransferQuery;
  getTransferLinksQuery: GetTransferLinksQuery;
};

type TransferPartBody = {
  categoryId: string;
  tagId?: string | null;
  paymentMethodId: string;
};

const partSchema = {
  type: "object",
  required: ["categoryId", "paymentMethodId"],
  properties: {
    categoryId: { type: "string", minLength: 1 },
    tagId: { type: ["string", "null"], minLength: 1 },
    paymentMethodId: { type: "string", minLength: 1 },
  },
};

type TransferPartChangeBody = {
  categoryId?: string;
  tagId?: string | null;
  paymentMethodId?: string;
};

const partChangeSchema = {
  type: "object",
  minProperties: 1,
  // la categoría y su etiqueta se cambian juntas; `tagId: null` la deja sin etiqueta
  dependencies: { categoryId: ["tagId"], tagId: ["categoryId"] },
  properties: partSchema.properties,
};

const familyParamsSchema = {
  type: "object",
  required: ["familyId"],
  properties: { familyId: { type: "string", minLength: 1 } },
};

const transferParamsSchema = {
  type: "object",
  required: ["familyId", "transferId"],
  properties: {
    familyId: { type: "string", minLength: 1 },
    transferId: { type: "string", minLength: 1 },
  },
};

function registerTransferRoutes(app: FastifyInstance, deps: TransferRoutesDependencies): void {
  app.post(
    "/families/:familyId/transfers",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: familyParamsSchema,
        body: {
          type: "object",
          required: [
            "id",
            "direction",
            "counterpartFamilyId",
            "amount",
            "currency",
            "title",
            "occurredOn",
            "own",
            "counterpart",
          ],
          properties: {
            id: { type: "string", minLength: 1 },
            direction: { type: "string", enum: ["OUT", "IN"] },
            counterpartFamilyId: { type: "string", minLength: 1 },
            amount: { type: "integer", minimum: 1 },
            currency: { type: "string", minLength: 1 },
            title: { type: "string", minLength: 1 },
            note: { type: ["string", "null"] },
            occurredOn: {
              type: "string",
              oneOf: [{ format: "date-time" }, { format: "date" }],
            },
            own: partSchema,
            counterpart: partSchema,
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId } = request.params as { familyId: string };
      const body = request.body as {
        id: string;
        direction: "OUT" | "IN";
        counterpartFamilyId: string;
        amount: number;
        currency: string;
        title: string;
        note?: string | null;
        occurredOn: string;
        own: TransferPartBody;
        counterpart: TransferPartBody;
      };
      const parts = await deps.createTransferUseCase.execute({
        id: TransferId.of(body.id),
        familyId: FamilyId.of(familyId),
        counterpartFamilyId: FamilyId.of(body.counterpartFamilyId),
        direction: toDirection(body.direction),
        requestedBy: request.userId,
        amount: Money.of(body.amount, Currency.of(body.currency)),
        title: Title.of(body.title),
        note: body.note ? Note.of(body.note) : null,
        occurredOn: TransactionDate.of(new Date(body.occurredOn)),
        own: toPartInput(body.own),
        counterpart: toPartInput(body.counterpart),
      });

      return reply
        .code(201)
        .send(await serializeTransfer(deps.getTransferLinksQuery, parts, request.userId));
    },
  );

  app.get(
    "/families/:familyId/transfers/latest",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: familyParamsSchema,
        querystring: {
          type: "object",
          required: ["counterpartFamilyId", "direction"],
          properties: {
            counterpartFamilyId: { type: "string", minLength: 1 },
            direction: { type: "string", enum: ["OUT", "IN"] },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId } = request.params as { familyId: string };
      const query = request.query as { counterpartFamilyId: string; direction: "OUT" | "IN" };
      const parts = await deps.getLatestTransferQuery.execute({
        familyId: FamilyId.of(familyId),
        counterpartFamilyId: FamilyId.of(query.counterpartFamilyId),
        direction: toDirection(query.direction),
        requestedBy: request.userId,
      });
      if (!parts) return reply.code(204).send();

      return reply
        .code(200)
        .send(await serializeTransfer(deps.getTransferLinksQuery, parts, request.userId));
    },
  );

  app.get(
    "/families/:familyId/transfers/:transferId",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: transferParamsSchema,
      },
    },
    async (request, reply) => {
      const { familyId, transferId } = request.params as { familyId: string; transferId: string };
      const parts = await deps.getTransferQuery.execute({
        familyId: FamilyId.of(familyId),
        transferId: TransferId.of(transferId),
        requestedBy: request.userId,
      });

      return reply
        .code(200)
        .send(await serializeTransfer(deps.getTransferLinksQuery, parts, request.userId));
    },
  );

  app.patch(
    "/families/:familyId/transfers/:transferId",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: transferParamsSchema,
        body: {
          type: "object",
          minProperties: 1,
          dependencies: { amount: ["currency"], currency: ["amount"] },
          properties: {
            amount: { type: "integer", minimum: 1 },
            currency: { type: "string", minLength: 1 },
            title: { type: "string", minLength: 1 },
            note: { type: ["string", "null"] },
            occurredOn: {
              type: "string",
              oneOf: [{ format: "date-time" }, { format: "date" }],
            },
            own: partChangeSchema,
            counterpart: partChangeSchema,
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId, transferId } = request.params as { familyId: string; transferId: string };
      const { amount, currency, title, note, occurredOn, own, counterpart } = request.body as {
        amount?: number;
        currency?: string;
        title?: string;
        note?: string | null;
        occurredOn?: string;
        own?: TransferPartChangeBody;
        counterpart?: TransferPartChangeBody;
      };
      const parts = await deps.updateTransferUseCase.execute({
        familyId: FamilyId.of(familyId),
        transferId: TransferId.of(transferId),
        requestedBy: request.userId,
        ...(amount === undefined || currency === undefined
          ? {}
          : { amount: Money.of(amount, Currency.of(currency)) }),
        ...(title === undefined ? {} : { title: Title.of(title) }),
        ...(note === undefined ? {} : { note: note ? Note.of(note) : null }),
        ...(occurredOn === undefined
          ? {}
          : { occurredOn: TransactionDate.of(new Date(occurredOn)) }),
        ...(own ? { own: toPartChange(own) } : {}),
        ...(counterpart ? { counterpart: toPartChange(counterpart) } : {}),
      });

      return reply
        .code(200)
        .send(await serializeTransfer(deps.getTransferLinksQuery, parts, request.userId));
    },
  );

  app.delete(
    "/families/:familyId/transfers/:transferId",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: { params: transferParamsSchema },
    },
    async (request, reply) => {
      const { familyId, transferId } = request.params as { familyId: string; transferId: string };
      await deps.deleteTransferUseCase.execute({
        familyId: FamilyId.of(familyId),
        transferId: TransferId.of(transferId),
        requestedBy: request.userId,
      });

      return reply.code(204).send();
    },
  );
}

function toDirection(direction: "OUT" | "IN"): TransferDirection {
  return direction === "OUT" ? TransferDirection.Out : TransferDirection.In;
}

function toPartChange(part: TransferPartChangeBody): TransferPartChange {
  return {
    ...(part.categoryId
      ? {
          category: {
            categoryId: CategoryId.of(part.categoryId),
            tagId: part.tagId ? TagId.of(part.tagId) : null,
          },
        }
      : {}),
    ...(part.paymentMethodId ? { paymentMethodId: PaymentMethodId.of(part.paymentMethodId) } : {}),
  };
}

function toPartInput(part: TransferPartBody): TransferPartInput {
  return {
    categoryId: CategoryId.of(part.categoryId),
    tagId: part.tagId ? TagId.of(part.tagId) : null,
    paymentMethodId: PaymentMethodId.of(part.paymentMethodId),
  };
}

export type { TransferRoutesDependencies };
export { registerTransferRoutes };
