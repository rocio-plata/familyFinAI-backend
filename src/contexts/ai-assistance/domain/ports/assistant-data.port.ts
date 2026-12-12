// src/contexts/ai-assistance/domain/ports/assistant-data.port.ts

type AssistantNamed = {
  id: string;
  name: string;
  /** Archivada: sigue contando en las cifras, con su nombre. */
  archived: boolean;
};

type AssistantCategory = AssistantNamed & {
  type: "EXPENSE" | "INCOME";
  tags: AssistantNamed[];
};

type AssistantMember = {
  userId: string;
  displayName: string;
};

type AssistantCatalog = {
  currency: string;
  categories: AssistantCategory[];
  paymentMethods: AssistantNamed[];
  /** Solo los miembros actuales. */
  members: AssistantMember[];
};

type AssistantItem = {
  type: "EXPENSE" | "INCOME";
  /** Unidad menor de `currency`. */
  amount: number;
  currency: string;
  /** Día del movimiento en el calendario local (`YYYY-MM-DD`). */
  day: string;
  categoryId: string;
  tagId: string | null;
  paymentMethodId: string;
  /** Quien lo registró. */
  memberId: string;
  title: string;
};

type AssistantBudget = {
  categoryId: string;
  limit: number;
  currency: string;
};

/**
 * Lectura de los datos de la familia que necesita el Asistente. Es de solo lectura: el
 * Asistente nunca escribe en los demás contextos.
 */
interface AssistantDataPort {
  loadCatalog(familyId: string): Promise<AssistantCatalog>;
  /** Movimientos cuyo día local cae entre `from` y `to`, ambos inclusive. */
  loadItems(familyId: string, from: string, to: string): Promise<AssistantItem[]>;
  /** Presupuestos del mes `YYYY-MM`. */
  loadBudgets(familyId: string, month: string): Promise<AssistantBudget[]>;
}

export type {
  AssistantBudget,
  AssistantCatalog,
  AssistantCategory,
  AssistantDataPort,
  AssistantItem,
  AssistantMember,
  AssistantNamed,
};
