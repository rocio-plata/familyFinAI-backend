// src/contexts/budgeting/infrastructure/http/budgeting.routes.ts
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import { toMoneyDto } from "../../../../platform/http/money.dto.js";
import { Currency } from "../../../../shared-kernel/domain/currency.js";
import { Money } from "../../../../shared-kernel/domain/money.js";
import { Period } from "../../../../shared-kernel/domain/period.js";
import type { GetFamilyDefaultCurrencyQuery } from "../../../family-access/application/queries/get-family-default-currency.query.js";
import { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { Role } from "../../../family-access/domain/value-objects/role.js";
import { CategoryId } from "../../../financial-tracking/domain/value-objects/category-id.js";
import type { ChangeBudgetAmountUseCase } from "../../application/commands/change-budget-amount.usecase.js";
import type { CopyPreviousMonthBudgetsUseCase } from "../../application/commands/copy-previous-month-budgets.usecase.js";
import type { CreateBudgetUseCase } from "../../application/commands/create-budget.usecase.js";
import type { DeleteBudgetUseCase } from "../../application/commands/delete-budget.usecase.js";
import type { GetBudgetsQuery } from "../../application/queries/get-budgets.query.js";
import type { Budget } from "../../domain/entities/budget.js";
import { BudgetId } from "../../domain/value-objects/budget-id.js";

interface BudgetingRoutesDependencies {
  authenticate: preHandlerHookHandler;
  requireFamilyMembership: (minRole?: Role) => preHandlerHookHandler;
  getFamilyDefaultCurrencyQuery: GetFamilyDefaultCurrencyQuery;
  createBudgetUseCase: CreateBudgetUseCase;
  changeBudgetAmountUseCase: ChangeBudgetAmountUseCase;
  deleteBudgetUseCase: DeleteBudgetUseCase;
  copyPreviousMonthBudgetsUseCase: CopyPreviousMonthBudgetsUseCase;
  getBudgetsQuery: GetBudgetsQuery;
}

const idSchema = { type: "string", minLength: 1 };
const periodSchema = { type: "string", pattern: "^[0-9]{4}-(0[1-9]|1[0-2])$" };
const amountSchema = { type: "integer", minimum: 1, maximum: Number.MAX_SAFE_INTEGER };
const currencySchema = { type: "string", minLength: 1 };
const familyParams = {
  type: "object",
  required: ["familyId"],
  properties: { familyId: idSchema },
};
const budgetParams = {
  type: "object",
  required: ["familyId", "budgetId"],
  properties: { familyId: idSchema, budgetId: { type: "string", format: "uuid" } },
};

function registerBudgetingRoutes(app: FastifyInstance, deps: BudgetingRoutesDependencies): void {
  const preHandler = [deps.authenticate, deps.requireFamilyMembership()];

  async function parseMoney(familyId: FamilyId, amount: number, currency?: string) {
    return Money.of(
      amount,
      currency
        ? Currency.of(currency)
        : await deps.getFamilyDefaultCurrencyQuery.execute({ familyId }),
    );
  }

  app.get(
    "/families/:familyId/budgets",
    {
      preHandler,
      schema: {
        params: familyParams,
        querystring: { type: "object", properties: { period: periodSchema } },
      },
    },
    async (request) => {
      const { familyId } = request.params as { familyId: string };
      const { period } = request.query as { period?: string };
      const budgets = await deps.getBudgetsQuery.execute({
        familyId: FamilyId.of(familyId),
        period: period ? parsePeriod(period) : Period.current(),
      });
      return budgets.map(serializeBudget);
    },
  );

  app.post(
    "/families/:familyId/budgets",
    {
      preHandler,
      schema: {
        params: familyParams,
        body: {
          type: "object",
          required: ["categoryId", "period", "amount"],
          properties: {
            categoryId: idSchema,
            period: periodSchema,
            amount: amountSchema,
            currency: currencySchema,
          },
        },
      },
    },
    async (request, reply) => {
      const { familyId } = request.params as { familyId: string };
      const { categoryId, period, amount, currency } = request.body as {
        categoryId: string;
        period: string;
        amount: number;
        currency?: string;
      };
      const parsedFamilyId = FamilyId.of(familyId);
      const budget = await deps.createBudgetUseCase.execute({
        familyId: parsedFamilyId,
        categoryId: CategoryId.of(categoryId),
        period: parsePeriod(period),
        limitAmount: await parseMoney(parsedFamilyId, amount, currency),
      });
      return reply.code(201).send(serializeBudget(budget));
    },
  );

  app.post(
    "/families/:familyId/budgets/copy-previous",
    {
      preHandler,
      schema: {
        params: familyParams,
        body: { type: "object", required: ["period"], properties: { period: periodSchema } },
      },
    },
    async (request, reply) => {
      const { familyId } = request.params as { familyId: string };
      const { period } = request.body as { period: string };
      const result = await deps.copyPreviousMonthBudgetsUseCase.execute({
        familyId: FamilyId.of(familyId),
        period: parsePeriod(period),
      });
      return reply.code(201).send({
        period,
        budgets: result.budgets.map(serializeBudget),
        omittedArchivedCount: result.omittedArchivedCount,
      });
    },
  );

  app.patch(
    "/families/:familyId/budgets/:budgetId",
    {
      preHandler,
      schema: {
        params: budgetParams,
        body: {
          type: "object",
          required: ["amount"],
          properties: { amount: amountSchema, currency: currencySchema },
        },
      },
    },
    async (request) => {
      const { familyId, budgetId } = request.params as { familyId: string; budgetId: string };
      const { amount, currency } = request.body as { amount: number; currency?: string };
      const parsedFamilyId = FamilyId.of(familyId);
      const budget = await deps.changeBudgetAmountUseCase.execute({
        familyId: parsedFamilyId,
        budgetId: BudgetId.of(budgetId),
        limitAmount: await parseMoney(parsedFamilyId, amount, currency),
      });
      return serializeBudget(budget);
    },
  );

  app.delete(
    "/families/:familyId/budgets/:budgetId",
    { preHandler, schema: { params: budgetParams } },
    async (request, reply) => {
      const { familyId, budgetId } = request.params as { familyId: string; budgetId: string };
      await deps.deleteBudgetUseCase.execute({
        familyId: FamilyId.of(familyId),
        budgetId: BudgetId.of(budgetId),
      });
      return reply.code(204).send();
    },
  );
}

function parsePeriod(value: string): Period {
  return Period.of(Number(value.slice(0, 4)), Number(value.slice(5, 7)));
}

function serializeBudget(budget: Budget) {
  return {
    id: budget.id.toString(),
    categoryId: budget.categoryId.toString(),
    period: budget.period.toString(),
    limitAmount: toMoneyDto(budget.limitAmount),
  };
}

export type { BudgetingRoutesDependencies };
export { registerBudgetingRoutes };
