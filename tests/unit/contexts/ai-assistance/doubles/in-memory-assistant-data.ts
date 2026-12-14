// tests/unit/contexts/ai-assistance/doubles/in-memory-assistant-data.ts
import type {
  AssistantBudget,
  AssistantCatalog,
  AssistantDataPort,
  AssistantItem,
} from "../../../../../src/contexts/ai-assistance/domain/ports/assistant-data.port.js";
import type {
  AssistantComposeRequest,
  AssistantPlan,
  AssistantPlanRequest,
  FinancialQuestionModelPort,
} from "../../../../../src/contexts/ai-assistance/domain/ports/financial-question-model.port.js";

const FOOD_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const TRANSPORT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const SALARY_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";
const CASH_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const ANA_ID = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const LUIS_ID = "cccccccc-cccc-4ccc-8ccc-ccccccccccc2";
const EX_ID = "cccccccc-cccc-4ccc-8ccc-ccccccccccc9";

const CATALOG: AssistantCatalog = {
  currency: "CLP",
  categories: [
    {
      id: FOOD_ID,
      name: "Supermercado",
      type: "EXPENSE",
      archived: false,
      tags: [{ id: "tag-1", name: "Frutas", archived: false }],
    },
    { id: TRANSPORT_ID, name: "Transporte", type: "EXPENSE", archived: true, tags: [] },
    { id: SALARY_ID, name: "Sueldo", type: "INCOME", archived: false, tags: [] },
  ],
  paymentMethods: [{ id: CASH_ID, name: "Efectivo", archived: false }],
  members: [
    { userId: ANA_ID, displayName: "Ana" },
    { userId: LUIS_ID, displayName: "Luis" },
  ],
};

function item(overrides: Partial<AssistantItem>): AssistantItem {
  return {
    type: "EXPENSE",
    amount: 1000,
    currency: "CLP",
    day: "2026-12-01",
    categoryId: FOOD_ID,
    tagId: null,
    paymentMethodId: CASH_ID,
    memberId: ANA_ID,
    title: "Compra",
    ...overrides,
  };
}

class InMemoryAssistantData implements AssistantDataPort {
  constructor(
    private readonly items: AssistantItem[] = [],
    private readonly budgets: AssistantBudget[] = [],
    private readonly catalog: AssistantCatalog = CATALOG,
  ) {}

  async loadCatalog(): Promise<AssistantCatalog> {
    return this.catalog;
  }

  async loadItems(_familyId: string, from: string, to: string): Promise<AssistantItem[]> {
    return this.items.filter((candidate) => candidate.day >= from && candidate.day <= to);
  }

  async loadBudgets(): Promise<AssistantBudget[]> {
    return this.budgets;
  }
}

/** Modelo con respuestas programadas que registra lo que recibe. */
class ScriptedQuestionModel implements FinancialQuestionModelPort {
  readonly planRequests: AssistantPlanRequest[] = [];
  readonly composeRequests: AssistantComposeRequest[] = [];

  constructor(
    private readonly planResult: AssistantPlan | Error,
    /** Una redacción, o varias en orden (la última se repite). */
    private readonly composeResult: string | Error | Array<string | Error> = "Respuesta {{f1}}.",
  ) {}

  async plan(request: AssistantPlanRequest): Promise<AssistantPlan> {
    this.planRequests.push(request);
    if (this.planResult instanceof Error) throw this.planResult;
    return this.planResult;
  }

  async compose(request: AssistantComposeRequest): Promise<string> {
    this.composeRequests.push(request);
    const results = Array.isArray(this.composeResult) ? this.composeResult : [this.composeResult];
    const result = results[Math.min(this.composeRequests.length, results.length) - 1];
    if (result === undefined) throw new Error("sin redacción configurada");
    if (result instanceof Error) throw result;
    return result;
  }
}

export {
  ANA_ID,
  CASH_ID,
  CATALOG,
  EX_ID,
  FOOD_ID,
  InMemoryAssistantData,
  item,
  LUIS_ID,
  SALARY_ID,
  ScriptedQuestionModel,
  TRANSPORT_ID,
};
