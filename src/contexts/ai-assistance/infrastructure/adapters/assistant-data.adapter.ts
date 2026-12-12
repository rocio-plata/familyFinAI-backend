// src/contexts/ai-assistance/infrastructure/adapters/assistant-data.adapter.ts
import { Period } from "../../../../shared-kernel/domain/period.js";
import type { GetBudgetsQuery } from "../../../budgeting/application/queries/get-budgets.query.js";
import type { GetFamilyDefaultCurrencyQuery } from "../../../family-access/application/queries/get-family-default-currency.query.js";
import type { GetFamilyMembersQuery } from "../../../family-access/application/queries/get-family-members.query.js";
import { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { GetCategoriesQuery } from "../../../financial-tracking/application/queries/get-categories.query.js";
import type { GetFinancialItemsQuery } from "../../../financial-tracking/application/queries/get-financial-items.query.js";
import type { GetPaymentMethodsQuery } from "../../../financial-tracking/application/queries/get-payment-methods.query.js";
import { CategoryStatus } from "../../../financial-tracking/domain/value-objects/category-status.js";
import { TagStatus } from "../../../financial-tracking/domain/value-objects/tag-status.js";
import type {
  AssistantBudget,
  AssistantCatalog,
  AssistantDataPort,
  AssistantItem,
} from "../../domain/ports/assistant-data.port.js";

type AssistantDataAdapterDependencies = {
  getCategoriesQuery: GetCategoriesQuery;
  getPaymentMethodsQuery: GetPaymentMethodsQuery;
  getFamilyMembersQuery: GetFamilyMembersQuery;
  getFamilyDefaultCurrencyQuery: GetFamilyDefaultCurrencyQuery;
  getFinancialItemsQuery: GetFinancialItemsQuery;
  /** Sin presupuestos configurados, las consultas de presupuesto no devuelven nada. */
  getBudgetsQuery?: GetBudgetsQuery | undefined;
  /** Zona en la que se decide el día de un movimiento (la misma que usa Reporting). */
  timeZone?: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Lee los datos de la familia de los contextos dueños, siempre en solo lectura. */
class FinancialDataAssistantAdapter implements AssistantDataPort {
  private readonly timeZone: string;

  constructor(private readonly deps: AssistantDataAdapterDependencies) {
    this.timeZone = deps.timeZone ?? process.env.REPORTING_TIMEZONE ?? "America/Santiago";
  }

  async loadCatalog(familyId: string): Promise<AssistantCatalog> {
    const id = FamilyId.of(familyId);
    const [currency, categories, methods, members] = await Promise.all([
      this.deps.getFamilyDefaultCurrencyQuery.execute({ familyId: id }),
      this.deps.getCategoriesQuery.execute({ familyId: id, includeDeprecated: true }),
      this.deps.getPaymentMethodsQuery.execute({ familyId: id, includeDeprecated: true }),
      this.deps.getFamilyMembersQuery.execute({ familyId: id }),
    ]);

    return {
      currency: currency.toString(),
      categories: categories.map((category) => ({
        id: category.id.toString(),
        name: category.name.toString(),
        type: category.type === "INCOME" ? "INCOME" : "EXPENSE",
        archived: category.status !== CategoryStatus.Active,
        tags: category.tags.map((tag) => ({
          id: tag.id.toString(),
          name: tag.name.toString(),
          archived: tag.status !== TagStatus.Active,
        })),
      })),
      paymentMethods: methods.map((method) => ({
        id: method.id.toString(),
        name: method.name.toString(),
        archived: method.status !== CategoryStatus.Active,
      })),
      members: members.map((member, index) => ({
        userId: member.userId.toString(),
        displayName: member.displayName?.trim() || `Miembro ${index + 1}`,
      })),
    };
  }

  async loadItems(familyId: string, from: string, to: string): Promise<AssistantItem[]> {
    // se pide un día de más por lado: el día local puede diferir del día UTC
    const items = await this.deps.getFinancialItemsQuery.execute({
      familyId: FamilyId.of(familyId),
      from: new Date(Date.parse(`${from}T00:00:00.000Z`) - DAY_MS),
      to: new Date(Date.parse(`${to}T23:59:59.999Z`) + DAY_MS),
    });

    return items
      .map((item) => ({
        type: item.type === "INCOME" ? ("INCOME" as const) : ("EXPENSE" as const),
        amount: item.amount.minorUnits,
        currency: item.amount.currency.toString(),
        day: localDay(item.occurredOn, this.timeZone),
        categoryId: item.categoryId.toString(),
        tagId: item.tagId?.toString() ?? null,
        paymentMethodId: item.paymentMethodId.toString(),
        memberId: item.recordedBy.toString(),
        title: item.title.toString(),
      }))
      .filter((item) => item.day >= from && item.day <= to);
  }

  async loadBudgets(familyId: string, month: string): Promise<AssistantBudget[]> {
    if (!this.deps.getBudgetsQuery) return [];
    const [year = 0, mon = 1] = month.split("-").map(Number);
    const budgets = await this.deps.getBudgetsQuery.execute({
      familyId: FamilyId.of(familyId),
      period: Period.of(year, mon),
    });
    return budgets.map((budget) => ({
      categoryId: budget.categoryId.toString(),
      limit: budget.limitAmount.minorUnits,
      currency: budget.limitAmount.currency.toString(),
    }));
  }
}

function localDay(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

export type { AssistantDataAdapterDependencies };
export { FinancialDataAssistantAdapter };
