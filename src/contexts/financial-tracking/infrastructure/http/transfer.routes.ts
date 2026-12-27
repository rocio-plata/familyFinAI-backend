// src/contexts/financial-tracking/infrastructure/http/transfer.routes.ts
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import { Currency } from "../../../../shared-kernel/domain/currency.js";
import { Money } from "../../../../shared-kernel/domain/money.js";
import { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { UserId } from "../../../family-access/domain/value-objects/user-id.js";
import type {
  CreateTransferUseCase,
  TransferPartInput,
  TransferParts,
} from "../../application/commands/create-transfer.usecase.js";
import { toFinancialItemDTO } from "../../application/queries/get-financial-items.query.js";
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
import { serializeFinancialItem } from "./financial-item.dto.js";

type TransferRoutesDependencies = {
  authenticate: preHandlerHookHandler;
  requireFamilyMembership: () => preHandlerHookHandler;
  createTransferUseCase: CreateTransferUseCase;
  getTransferQuery: GetTransferQuery;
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

function registerTransferRoutes(app: FastifyInstance, deps: TransferRoutesDependencies): void {
  app.post(
    "/families/:familyId/transfers",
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
        direction: body.direction === "OUT" ? TransferDirection.Out : TransferDirection.In,
        requestedBy: request.userId,
        amount: Money.of(body.amount, Currency.of(body.currency)),
        title: Title.of(body.title),
        note: body.note ? Note.of(body.note) : null,
        occurredOn: TransactionDate.of(new Date(body.occurredOn)),
        own: toPartInput(body.own),
        counterpart: toPartInput(body.counterpart),
      });

      return reply.code(201).send(await serializeTransfer(deps, parts, request.userId));
    },
  );

  app.get(
    "/families/:familyId/transfers/:transferId",
    {
      preHandler: [deps.authenticate, deps.requireFamilyMembership()],
      schema: {
        params: {
          type: "object",
          required: ["familyId", "transferId"],
          properties: {
            familyId: { type: "string", minLength: 1 },
            transferId: { type: "string", minLength: 1 },
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId, transferId } = request.params as { familyId: string; transferId: string };
      const parts = await deps.getTransferQuery.execute({
        familyId: FamilyId.of(familyId),
        transferId: TransferId.of(transferId),
        requestedBy: request.userId,
      });

      return reply.code(200).send(await serializeTransfer(deps, parts, request.userId));
    },
  );
}

function toPartInput(part: TransferPartBody): TransferPartInput {
  return {
    categoryId: CategoryId.of(part.categoryId),
    tagId: part.tagId ? TagId.of(part.tagId) : null,
    paymentMethodId: PaymentMethodId.of(part.paymentMethodId),
  };
}

async function serializeTransfer(
  deps: TransferRoutesDependencies,
  { transfer, own, counterpart }: TransferParts,
  viewerId: UserId,
) {
  const links = await deps.getTransferLinksQuery.execute({ items: [own, counterpart], viewerId });
  return {
    id: transfer.id.toString(),
    own: serializeFinancialItem(toFinancialItemDTO(own), links.get(own.id.toString())),
    counterpart: serializeFinancialItem(
      toFinancialItemDTO(counterpart),
      links.get(counterpart.id.toString()),
    ),
  };
}

export type { TransferRoutesDependencies };
export { registerTransferRoutes };
