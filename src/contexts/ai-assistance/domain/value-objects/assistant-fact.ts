// src/contexts/ai-assistance/domain/value-objects/assistant-fact.ts

type AssistantMoney = { amount: number; currency: string };

/** Cifra calculada por el backend sobre los movimientos; el modelo nunca la produce. */
type AssistantFact = {
  label: string;
  amount: AssistantMoney;
  /** Solo en los hechos de presupuesto: el límite del mes. */
  limit: AssistantMoney | null;
  /** Un decimal; con signo en las variaciones. */
  percentage: number | null;
  from: string;
  to: string;
  type: "EXPENSE" | "INCOME" | null;
  categoryId: string | null;
  tagId: string | null;
  paymentMethodId: string | null;
  memberId: string | null;
};

export type { AssistantFact, AssistantMoney };
