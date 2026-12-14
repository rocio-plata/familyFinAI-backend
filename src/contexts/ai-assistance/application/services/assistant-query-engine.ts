// src/contexts/ai-assistance/application/services/assistant-query-engine.ts
import type {
  AssistantBudget,
  AssistantCatalog,
  AssistantDataPort,
  AssistantItem,
} from "../../domain/ports/assistant-data.port.js";
import type { AssistantQuery } from "../../domain/ports/financial-question-model.port.js";
import type { AssistantFact } from "../../domain/value-objects/assistant-fact.js";
import {
  addMonths,
  firstDayOf,
  isCalendarDate,
  lastDayOf,
  monthLabel,
  monthOf,
  monthsBetween,
  rangeLabel,
} from "./assistant-dates.js";

const MAX_MONTHS_BACK = 24;
const MAX_FACTS = 40;
const DEFAULT_GROUPS = 10;
const DEFAULT_TOP_ITEMS = 5;
const MAX_TOP_ITEMS = 10;
const EX_MEMBER = "Ex-miembro";

type AssistantFactEntry = {
  fact: AssistantFact;
  /** Título del movimiento: solo se llena en «mayores movimientos». */
  itemTitle: string | null;
  /** Un porcentaje con signo (variaciones) o sin él (participaciones). */
  signedPercentage: boolean;
  /**
   * Nombre de lo que mide la cifra (categoría, etiqueta, medio de pago o miembro), para
   * comprobar que la respuesta la cita junto a ese nombre; null si no tiene uno.
   */
  subject: string | null;
  /** De qué es el porcentaje, para el modelo; null si la cifra no tiene porcentaje. */
  percentageMeaning: string | null;
};

type AssistantEngineResult =
  | { ok: true; entries: AssistantFactEntry[] }
  /** Algo de la pregunta no se pudo resolver: `message` se lo explica a la persona. */
  | { ok: false; message: string };

type Filters = {
  type: "EXPENSE" | "INCOME";
  categoryId: string | null;
  tagId: string | null;
  paymentMethodId: string | null;
  memberId: string | null;
};

class UnresolvableQueryError extends Error {}

/**
 * Calcula las cifras del Asistente sobre los movimientos (la misma fuente de verdad que la
 * app). El modelo solo elige la consulta; toda suma, porcentaje y orden sale de aquí.
 */
class AssistantQueryEngine {
  constructor(private readonly data: AssistantDataPort) {}

  async run(
    familyId: string,
    queries: AssistantQuery[],
    catalog: AssistantCatalog,
    today: string,
  ): Promise<AssistantEngineResult> {
    const entries: AssistantFactEntry[] = [];
    try {
      for (const query of queries) {
        entries.push(...(await this.runOne(familyId, query, catalog, today)));
      }
    } catch (error) {
      if (error instanceof UnresolvableQueryError) return { ok: false, message: error.message };
      throw error;
    }
    return { ok: true, entries: entries.slice(0, MAX_FACTS) };
  }

  private async runOne(
    familyId: string,
    query: AssistantQuery,
    catalog: AssistantCatalog,
    today: string,
  ): Promise<AssistantFactEntry[]> {
    const range = resolveRange(query.from, query.to, today);
    const filters = resolveFilters(query, catalog);

    switch (query.kind) {
      case "BUDGETS":
        return this.budgets(familyId, range, filters, catalog, today);
      case "COMPARE":
        return this.compare(familyId, query, range, filters, catalog, today);
      default: {
        const items = await this.data.loadItems(familyId, range.from, range.to);
        return summarize(query, range, filters, catalog, items);
      }
    }
  }

  private async compare(
    familyId: string,
    query: AssistantQuery,
    current: Range,
    filters: Filters,
    catalog: AssistantCatalog,
    today: string,
  ): Promise<AssistantFactEntry[]> {
    if (query.compareFrom === null || query.compareTo === null) {
      throw new UnresolvableQueryError(
        "Para comparar necesito saber con qué período. ¿Con cuál lo comparo?",
      );
    }
    const previous = resolveRange(query.compareFrom, query.compareTo, today);
    const from = current.from < previous.from ? current.from : previous.from;
    const to = current.to > previous.to ? current.to : previous.to;
    const items = await this.data.loadItems(familyId, from, to);

    const totals = (range: Range) => totalsByCurrency(select(items, range, filters), catalog);
    const currentTotals = totals(current);
    const previousTotals = totals(previous);
    const scope = scopeLabel(filters, catalog);
    const kind = filters.type === "EXPENSE" ? "Gastos" : "Ingresos";
    const entries: AssistantFactEntry[] = [];

    for (const currency of currencies(currentTotals, previousTotals)) {
      const now = currentTotals.get(currency) ?? 0;
      const before = previousTotals.get(currency) ?? 0;
      const base = { type: filters.type, ...ids(filters) };
      entries.push(
        entry({
          ...base,
          label: `${kind}${scope}, ${rangeLabel(current.from, current.to)}`,
          amount: { amount: now, currency },
          from: current.from,
          to: current.to,
        }),
        entry({
          ...base,
          label: `${kind}${scope}, ${rangeLabel(previous.from, previous.to)}`,
          amount: { amount: before, currency },
          from: previous.from,
          to: previous.to,
        }),
        entry(
          {
            ...base,
            label: `Variación de ${kind.toLowerCase()}${scope}: ${rangeLabel(current.from, current.to)} frente a ${rangeLabel(previous.from, previous.to)}`,
            amount: { amount: now - before, currency },
            percentage: before === 0 ? null : round1(((now - before) / before) * 100),
            from: current.from,
            to: current.to,
          },
          { signedPercentage: true, percentageMeaning: "de variación" },
        ),
      );
    }
    return entries;
  }

  private async budgets(
    familyId: string,
    range: Range,
    filters: Filters,
    catalog: AssistantCatalog,
    today: string,
  ): Promise<AssistantFactEntry[]> {
    const month = monthOf(range.from);
    const from = firstDayOf(month);
    const to = min(lastDayOf(month), today);
    const [budgets, items] = await Promise.all([
      this.data.loadBudgets(familyId, month),
      this.data.loadItems(familyId, from, to),
    ]);
    const expenses = items.filter((item) => item.type === "EXPENSE");

    return budgets
      .filter((budget) => filters.categoryId === null || budget.categoryId === filters.categoryId)
      .map((budget) => budgetEntry(budget, expenses, catalog, month, from, to))
      .sort((a, b) => (b.fact.percentage ?? 0) - (a.fact.percentage ?? 0));
  }
}

function budgetEntry(
  budget: AssistantBudget,
  expenses: AssistantItem[],
  catalog: AssistantCatalog,
  month: string,
  from: string,
  to: string,
): AssistantFactEntry {
  // lo gastado es lo que calcula la app: suma de gastos de esa categoría en el mes
  const spent = expenses
    .filter((item) => item.categoryId === budget.categoryId && item.currency === budget.currency)
    .reduce((sum, item) => sum + item.amount, 0);
  const category = catalog.categories.find((candidate) => candidate.id === budget.categoryId);
  const name = category?.name ?? "categoría eliminada";
  return entry(
    {
      label: `Presupuesto de ${name}, ${monthLabel(month)}`,
      amount: { amount: spent, currency: budget.currency },
      limit: { amount: budget.limit, currency: budget.currency },
      percentage: budget.limit === 0 ? null : round1((spent / budget.limit) * 100),
      from,
      to,
      type: "EXPENSE",
      categoryId: budget.categoryId,
    },
    { subject: name, percentageMeaning: "usado del límite" },
  );
}

function summarize(
  query: AssistantQuery,
  range: Range,
  filters: Filters,
  catalog: AssistantCatalog,
  allItems: AssistantItem[],
): AssistantFactEntry[] {
  const items = select(allItems, range, filters);
  const kind = filters.type === "EXPENSE" ? "Gastos" : "Ingresos";
  const scope = scopeLabel(filters, catalog);
  const period = rangeLabel(range.from, range.to);

  switch (query.kind) {
    case "TOTAL": {
      const totals = totalsByCurrency(items, catalog);
      return [...totals].map(([currency, amount]) =>
        entry({
          label: `${kind}${scope}, ${period}`,
          amount: { amount, currency },
          from: range.from,
          to: range.to,
          type: filters.type,
          ...ids(filters),
        }),
      );
    }
    case "BY_CATEGORY":
    case "BY_TAG":
    case "BY_PAYMENT_METHOD":
    case "BY_MEMBER":
      return groupedEntries(query, range, filters, catalog, items, kind, period);
    case "TREND":
      return trendEntries(range, filters, catalog, items, kind, scope);
    case "TOP_ITEMS":
      return topItemEntries(query, range, filters, catalog, items);
    default:
      return [];
  }
}

function groupedEntries(
  query: AssistantQuery,
  range: Range,
  filters: Filters,
  catalog: AssistantCatalog,
  items: AssistantItem[],
  kind: string,
  period: string,
): AssistantFactEntry[] {
  const limit = clamp(query.limit ?? DEFAULT_GROUPS, 1, DEFAULT_GROUPS);
  const keyOf = (item: AssistantItem): string | null => {
    switch (query.kind) {
      case "BY_CATEGORY":
        return item.categoryId;
      case "BY_TAG":
        return item.tagId;
      case "BY_PAYMENT_METHOD":
        return item.paymentMethodId;
      default:
        return item.memberId;
    }
  };

  const entries: AssistantFactEntry[] = [];
  for (const currency of itemCurrencies(items)) {
    const ofCurrency = items.filter((item) => item.currency === currency);
    const total = ofCurrency.reduce((sum, item) => sum + item.amount, 0);
    const groups = new Map<string | null, number>();
    for (const item of ofCurrency) {
      groups.set(keyOf(item), (groups.get(keyOf(item)) ?? 0) + item.amount);
    }
    const ranked = [...groups].sort((a, b) => b[1] - a[1]).slice(0, limit);
    for (const [key, amount] of ranked) {
      const name = groupName(query.kind, key, catalog);
      entries.push(
        entry(
          {
            label: `${kind} en ${name}, ${period}`,
            amount: { amount, currency },
            percentage: total === 0 ? null : round1((amount / total) * 100),
            from: range.from,
            to: range.to,
            type: filters.type,
            ...ids(filters),
            ...(query.kind === "BY_CATEGORY" ? { categoryId: key } : {}),
            ...(query.kind === "BY_TAG" ? { tagId: key } : {}),
            ...(query.kind === "BY_PAYMENT_METHOD" ? { paymentMethodId: key } : {}),
            ...(query.kind === "BY_MEMBER" ? { memberId: key } : {}),
          },
          { subject: name, percentageMeaning: `del total de ${kind.toLowerCase()} del período` },
        ),
      );
    }
    // el total del período, para que «en total» tenga su propia cifra
    entries.push(
      entry({
        label: `${kind} totales, ${period}`,
        amount: { amount: total, currency },
        from: range.from,
        to: range.to,
        type: filters.type,
        ...ids(filters),
      }),
    );
  }
  return entries;
}

function groupName(kind: string, key: string | null, catalog: AssistantCatalog): string {
  if (kind === "BY_CATEGORY") {
    return (
      catalog.categories.find((category) => category.id === key)?.name ?? "categoría eliminada"
    );
  }
  if (kind === "BY_TAG") {
    if (key === null) return "sin etiqueta";
    for (const category of catalog.categories) {
      const tag = category.tags.find((candidate) => candidate.id === key);
      if (tag) return `${category.name} / ${tag.name}`;
    }
    return "etiqueta eliminada";
  }
  if (kind === "BY_PAYMENT_METHOD") {
    return catalog.paymentMethods.find((method) => method.id === key)?.name ?? "medio eliminado";
  }
  return catalog.members.find((member) => member.userId === key)?.displayName ?? EX_MEMBER;
}

function trendEntries(
  range: Range,
  filters: Filters,
  catalog: AssistantCatalog,
  items: AssistantItem[],
  kind: string,
  scope: string,
): AssistantFactEntry[] {
  const months = monthsBetween(range.from, range.to);
  const entries: AssistantFactEntry[] = [];
  for (const currency of itemCurrencies(items, catalog)) {
    for (const month of months) {
      const from = max(firstDayOf(month), range.from);
      const to = min(lastDayOf(month), range.to);
      const amount = items
        .filter((item) => item.currency === currency && item.day >= from && item.day <= to)
        .reduce((sum, item) => sum + item.amount, 0);
      entries.push(
        entry({
          label: `${kind}${scope}, ${monthLabel(month)}`,
          amount: { amount, currency },
          from,
          to,
          type: filters.type,
          ...ids(filters),
        }),
      );
    }
  }
  return entries;
}

function topItemEntries(
  query: AssistantQuery,
  range: Range,
  filters: Filters,
  catalog: AssistantCatalog,
  items: AssistantItem[],
): AssistantFactEntry[] {
  const limit = clamp(query.limit ?? DEFAULT_TOP_ITEMS, 1, MAX_TOP_ITEMS);
  const entries: AssistantFactEntry[] = [];
  for (const currency of itemCurrencies(items)) {
    const top = items
      .filter((item) => item.currency === currency)
      .sort((a, b) => b.amount - a.amount || (a.day < b.day ? 1 : -1))
      .slice(0, limit);
    for (const item of top) {
      const category = catalog.categories.find((candidate) => candidate.id === item.categoryId);
      entries.push({
        ...entry({
          label: `${category?.name ?? "Sin categoría"}, ${rangeLabel(item.day, item.day)}`,
          amount: { amount: item.amount, currency },
          from: item.day,
          to: item.day,
          type: filters.type,
          ...ids(filters),
          categoryId: item.categoryId,
          tagId: item.tagId,
          paymentMethodId: item.paymentMethodId,
          memberId: item.memberId,
        }),
        itemTitle: item.title,
      });
    }
  }
  void range;
  return entries;
}

type Range = { from: string; to: string };

function resolveRange(from: string, to: string, today: string): Range {
  if (!isCalendarDate(from) || !isCalendarDate(to)) {
    throw new UnresolvableQueryError(
      "No pude entender el período de tu pregunta. ¿De qué fechas hablas?",
    );
  }
  const earliest = firstDayOf(addMonths(monthOf(today), -(MAX_MONTHS_BACK - 1)));
  if (from < earliest) {
    throw new UnresolvableQueryError(
      `Solo puedo consultar hasta ${MAX_MONTHS_BACK} meses hacia atrás. ¿Probamos con un período más reciente?`,
    );
  }
  const end = min(to, today);
  if (from > end) {
    throw new UnresolvableQueryError(
      "Ese período todavía no ocurre o está al revés. ¿De qué fechas hablas?",
    );
  }
  return { from, to: end };
}

function resolveFilters(query: AssistantQuery, catalog: AssistantCatalog): Filters {
  const category =
    query.categoryName === null
      ? null
      : findOne(
          catalog.categories.filter(
            (candidate) => candidate.type === query.type || query.kind === "BUDGETS",
          ),
          query.categoryName,
          (candidate) => candidate.name,
          "categoría",
        );

  let tagId: string | null = null;
  if (query.tagName !== null) {
    const pool = (category ? [category] : catalog.categories).flatMap((candidate) =>
      candidate.tags.map((tag) => ({ id: tag.id, name: tag.name })),
    );
    tagId = findOne(pool, query.tagName, (tag) => tag.name, "etiqueta").id;
  }

  const method =
    query.paymentMethodName === null
      ? null
      : findOne(catalog.paymentMethods, query.paymentMethodName, (m) => m.name, "medio de pago");

  const member =
    query.memberName === null
      ? null
      : findOne(catalog.members, query.memberName, (m) => m.displayName, "miembro");

  return {
    type: query.type,
    categoryId: category?.id ?? null,
    tagId,
    paymentMethodId: method?.id ?? null,
    memberId: member?.userId ?? null,
  };
}

/** Busca por nombre sin distinguir mayúsculas ni tildes; si es ambiguo o no existe, lo dice. */
function findOne<T>(pool: T[], wanted: string, nameOf: (value: T) => string, noun: string): T {
  const target = normalize(wanted);
  const exact = pool.filter((candidate) => normalize(nameOf(candidate)) === target);
  const matches =
    exact.length > 0
      ? exact
      : pool.filter((candidate) => normalize(nameOf(candidate)).split(" ").includes(target));
  if (matches.length === 1 && matches[0] !== undefined) return matches[0];
  if (matches.length > 1) {
    throw new UnresolvableQueryError(
      `Hay más de un ${noun} que coincide con «${wanted}». ¿A cuál te refieres?`,
    );
  }
  throw new UnresolvableQueryError(
    `No encontré ningún ${noun} llamado «${wanted}». ¿Lo escribes de otra forma?`,
  );
}

function normalize(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toLowerCase();
}

function select(items: AssistantItem[], range: Range, filters: Filters): AssistantItem[] {
  return items.filter(
    (item) =>
      item.type === filters.type &&
      item.day >= range.from &&
      item.day <= range.to &&
      (filters.categoryId === null || item.categoryId === filters.categoryId) &&
      (filters.tagId === null || item.tagId === filters.tagId) &&
      (filters.paymentMethodId === null || item.paymentMethodId === filters.paymentMethodId) &&
      (filters.memberId === null || item.memberId === filters.memberId),
  );
}

/** Suma por moneda; nunca mezcla monedas. Sin movimientos devuelve la moneda de la familia en 0. */
function totalsByCurrency(items: AssistantItem[], catalog: AssistantCatalog): Map<string, number> {
  const totals = new Map<string, number>();
  for (const item of items)
    totals.set(item.currency, (totals.get(item.currency) ?? 0) + item.amount);
  if (totals.size === 0) totals.set(catalog.currency, 0);
  return totals;
}

function currencies(...maps: Array<Map<string, number>>): string[] {
  return [...new Set(maps.flatMap((map) => [...map.keys()]))].sort();
}

function itemCurrencies(items: AssistantItem[], catalog?: AssistantCatalog): string[] {
  const found = [...new Set(items.map((item) => item.currency))].sort();
  return found.length === 0 && catalog ? [catalog.currency] : found;
}

function scopeLabel(filters: Filters, catalog: AssistantCatalog): string {
  const parts: string[] = [];
  if (filters.categoryId) {
    parts.push(groupName("BY_CATEGORY", filters.categoryId, catalog));
  }
  if (filters.tagId) parts.push(groupName("BY_TAG", filters.tagId, catalog));
  if (filters.paymentMethodId) {
    parts.push(groupName("BY_PAYMENT_METHOD", filters.paymentMethodId, catalog));
  }
  if (filters.memberId) parts.push(`de ${groupName("BY_MEMBER", filters.memberId, catalog)}`);
  return parts.length === 0 ? "" : ` en ${parts.join(" · ")}`.replace(" en de ", " de ");
}

function ids(filters: Filters) {
  return {
    categoryId: filters.categoryId,
    tagId: filters.tagId,
    paymentMethodId: filters.paymentMethodId,
    memberId: filters.memberId,
  };
}

type EntryInput = Partial<AssistantFact> & Pick<AssistantFact, "label" | "amount" | "from" | "to">;

type EntryOptions = {
  signedPercentage?: boolean;
  subject?: string | null;
  percentageMeaning?: string | null;
};

function entry(input: EntryInput, options: EntryOptions = {}): AssistantFactEntry {
  return {
    fact: {
      limit: null,
      percentage: null,
      type: null,
      categoryId: null,
      tagId: null,
      paymentMethodId: null,
      memberId: null,
      ...input,
    },
    itemTitle: null,
    signedPercentage: options.signedPercentage ?? false,
    subject: options.subject ?? null,
    percentageMeaning: options.percentageMeaning ?? null,
  };
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, Math.trunc(value)));
}

function min(a: string, b: string): string {
  return a < b ? a : b;
}

function max(a: string, b: string): string {
  return a > b ? a : b;
}

export type { AssistantEngineResult, AssistantFactEntry };
export { AssistantQueryEngine };
