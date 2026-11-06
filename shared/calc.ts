import {
  PRIORITIES,
  PRIORITY_RANK,
  type Category,
  type Dataset,
  type Expense,
  type InventoryItem,
  type PendingItem,
  type PriceEntry,
  type Priority,
} from './schemas.ts';

/** Redondeo a centavos para evitar errores de coma flotante en sumas. */
export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function sum(values: number[]): number {
  return round2(values.reduce((acc, v) => acc + v, 0));
}

export const itemTotal = (i: Pick<InventoryItem, 'unitPrice' | 'quantity'>) => round2(i.unitPrice * i.quantity);
export const pendingTotal = (p: Pick<PendingItem, 'estimatedUnitPrice' | 'quantity'>) =>
  round2(p.estimatedUnitPrice * p.quantity);

export type ProjectScope = string | 'all';

export function inScope<T extends { projectId: string | null }>(rows: T[], scope: ProjectScope): T[] {
  if (scope === 'all') return rows;
  return rows.filter((r) => r.projectId === scope);
}

/* ------------------------------------------------------------------ */
/* Historial de compras (derivado)                                     */
/* ------------------------------------------------------------------ */

export interface HistoryEntry {
  id: string;
  kind: 'equipo' | 'gasto';
  refId: string;
  projectId: string;
  date: string;
  description: string;
  detail: string;
  categoryId: string | null;
  supplierId: string | null;
  quantity: number;
  unitPrice: number;
  amount: number;
  fromPending: boolean;
}

/**
 * El historial se arma a partir de dos fuentes, sin duplicar datos:
 *  - Equipos del inventario marcados como "compra" (incluye los comprados desde la lista de pendientes).
 *  - Gastos registrados manualmente (envíos, instalación, servicios, etc.).
 */
export function buildHistory(items: InventoryItem[], expenses: Expense[]): HistoryEntry[] {
  const fromItems: HistoryEntry[] = items
    .filter((i) => i.countsAsPurchase && i.unitPrice * i.quantity > 0)
    .map((i) => ({
      id: `item:${i.id}`,
      kind: 'equipo' as const,
      refId: i.id,
      projectId: i.projectId,
      date: i.acquiredAt ?? i.createdAt.slice(0, 10),
      description: i.name,
      detail: [i.brand, i.model].filter(Boolean).join(' '),
      categoryId: i.categoryId,
      supplierId: i.supplierId,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      amount: itemTotal(i),
      fromPending: i.pendingId !== null,
    }));
  const fromExpenses: HistoryEntry[] = expenses.map((e) => ({
    id: `expense:${e.id}`,
    kind: 'gasto' as const,
    refId: e.id,
    projectId: e.projectId,
    date: e.date,
    description: e.description,
    detail: e.notes,
    categoryId: e.categoryId,
    supplierId: e.supplierId,
    quantity: 1,
    unitPrice: e.amount,
    amount: round2(e.amount),
    fromPending: false,
  }));
  return [...fromItems, ...fromExpenses].sort((a, b) => b.date.localeCompare(a.date) || a.description.localeCompare(b.description));
}

/* ------------------------------------------------------------------ */
/* Estadísticas                                                        */
/* ------------------------------------------------------------------ */

export interface Stats {
  budget: number;
  inventoryCount: number;
  inventoryUnits: number;
  pendingCount: number;
  pendingUnits: number;
  boughtFromListCount: number;
  discardedCount: number;
  totalRegistered: number;
  purchasesCount: number;
  inventoryValue: number;
  pendingCost: number;
  invested: number;
  equipmentSpent: number;
  expensesTotal: number;
  available: number;
  /** presupuesto - invertido - pendiente (negativo = falta dinero) */
  balanceAfterPending: number;
  /** dinero que excede el presupuesto si se compra todo lo pendiente */
  shortfall: number;
  projectedTotal: number;
  completionByCount: number;
  completionByMoney: number;
  budgetUsedPct: number;
  urgentCount: number;
  urgentCost: number;
}

export function computeStats(data: Dataset, scope: ProjectScope): Stats {
  const items = inScope(data.items, scope);
  const pending = inScope(data.pending, scope);
  const expenses = inScope(data.expenses, scope);
  const projects = scope === 'all' ? data.projects : data.projects.filter((p) => p.id === scope);

  const open = pending.filter((p) => p.status === 'pendiente');
  const history = buildHistory(items, expenses);

  const budget = sum(projects.map((p) => p.budget));
  const inventoryValue = sum(items.map(itemTotal));
  const pendingCost = sum(open.map(pendingTotal));
  const invested = sum(history.map((h) => h.amount));
  const equipmentSpent = sum(history.filter((h) => h.kind === 'equipo').map((h) => h.amount));
  const expensesTotal = sum(expenses.map((e) => e.amount));
  const available = round2(budget - invested);
  const balanceAfterPending = round2(budget - invested - pendingCost);
  const urgent = open.filter((p) => p.priority === 'urgente');

  const owned = items.length;
  const denomCount = owned + open.length;
  const denomMoney = invested + pendingCost;

  return {
    budget,
    inventoryCount: owned,
    inventoryUnits: items.reduce((a, i) => a + i.quantity, 0),
    pendingCount: open.length,
    pendingUnits: open.reduce((a, p) => a + p.quantity, 0),
    boughtFromListCount: pending.filter((p) => p.status === 'comprado').length,
    discardedCount: pending.filter((p) => p.status === 'descartado').length,
    totalRegistered: owned + open.length,
    purchasesCount: history.length,
    inventoryValue,
    pendingCost,
    invested,
    equipmentSpent,
    expensesTotal,
    available,
    balanceAfterPending,
    shortfall: balanceAfterPending < 0 && budget > 0 ? -balanceAfterPending : 0,
    projectedTotal: round2(invested + pendingCost),
    completionByCount: denomCount === 0 ? 0 : owned / denomCount,
    completionByMoney: denomMoney === 0 ? (owned > 0 ? 1 : 0) : invested / denomMoney,
    budgetUsedPct: budget > 0 ? invested / budget : 0,
    urgentCount: urgent.length,
    urgentCost: sum(urgent.map(pendingTotal)),
  };
}

/* ------------------------------------------------------------------ */
/* Agrupaciones para gráficos                                          */
/* ------------------------------------------------------------------ */

export interface CategoryAmount {
  categoryId: string;
  name: string;
  color: string;
  amount: number;
  count: number;
}

export function amountByCategory(
  rows: { categoryId: string | null; amount: number }[],
  categories: Category[],
): CategoryAmount[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const acc = new Map<string, CategoryAmount>();
  for (const r of rows) {
    const key = r.categoryId ?? 'none';
    const cat = r.categoryId ? byId.get(r.categoryId) : undefined;
    const cur =
      acc.get(key) ??
      ({ categoryId: key, name: cat?.name ?? 'Sin categoría', color: cat?.color ?? '#71717a', amount: 0, count: 0 } as CategoryAmount);
    cur.amount = round2(cur.amount + r.amount);
    cur.count += 1;
    acc.set(key, cur);
  }
  return [...acc.values()].filter((c) => c.amount > 0).sort((a, b) => b.amount - a.amount);
}

export interface PriorityAmount {
  priority: Priority;
  count: number;
  amount: number;
  /** Acumulado: lo que cuesta comprar esta prioridad y todas las más urgentes. */
  cumulative: number;
}

export function pendingByPriority(pending: PendingItem[]): PriorityAmount[] {
  const open = pending.filter((p) => p.status === 'pendiente');
  let cumulative = 0;
  return PRIORITIES.map((priority) => {
    const rows = open.filter((p) => p.priority === priority);
    const amount = sum(rows.map(pendingTotal));
    cumulative = round2(cumulative + amount);
    return { priority, count: rows.length, amount, cumulative };
  });
}

export interface MonthAmount {
  key: string; // YYYY-MM
  amount: number;
}

/** Gasto mensual de los últimos `months` meses (incluye el actual). */
export function monthlySpending(history: HistoryEntry[], months = 12, today = new Date()): MonthAmount[] {
  const keys: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  const totals = new Map(keys.map((k) => [k, 0]));
  for (const h of history) {
    const k = h.date.slice(0, 7);
    if (totals.has(k)) totals.set(k, round2((totals.get(k) ?? 0) + h.amount));
  }
  return keys.map((key) => ({ key, amount: totals.get(key) ?? 0 }));
}

/* ------------------------------------------------------------------ */
/* Precios                                                             */
/* ------------------------------------------------------------------ */

export interface PriceTrend {
  entries: PriceEntry[];
  first: number | null;
  last: number | null;
  previous: number | null;
  diff: number;
  pct: number;
}

export function priceTrend(pendingId: string, history: PriceEntry[]): PriceTrend {
  const entries = history
    .filter((h) => h.pendingId === pendingId)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  const first = entries[0]?.price ?? null;
  const last = entries.at(-1)?.price ?? null;
  const previous = entries.length >= 2 ? entries[entries.length - 2].price : null;
  const diff = previous !== null && last !== null ? round2(last - previous) : 0;
  const pct = previous ? diff / previous : 0;
  return { entries, first, last, previous, diff, pct };
}

export interface PriceChange {
  entry: PriceEntry;
  previous: number;
  diff: number;
  pct: number;
}

/** Todos los cambios de precio (entradas con un precio anterior distinto). */
export function priceChanges(history: PriceEntry[]): PriceChange[] {
  const byPending = new Map<string, PriceEntry[]>();
  for (const h of history) {
    const list = byPending.get(h.pendingId) ?? [];
    list.push(h);
    byPending.set(h.pendingId, list);
  }
  const changes: PriceChange[] = [];
  for (const list of byPending.values()) {
    list.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
    for (let i = 1; i < list.length; i++) {
      const previous = list[i - 1].price;
      const diff = round2(list[i].price - previous);
      if (diff === 0) continue;
      changes.push({ entry: list[i], previous, diff, pct: previous ? diff / previous : 0 });
    }
  }
  return changes.sort((a, b) => b.entry.date.localeCompare(a.entry.date) || b.entry.createdAt.localeCompare(a.entry.createdAt));
}

/* ------------------------------------------------------------------ */
/* Ordenamiento                                                        */
/* ------------------------------------------------------------------ */

export function comparePriority(a: Priority, b: Priority) {
  return PRIORITY_RANK[a] - PRIORITY_RANK[b];
}
