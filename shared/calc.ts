import {
  PRIORITIES,
  PRIORITY_RANK,
  type Category,
  type Dataset,
  type Equipment,
  type Expense,
  type PriceEntry,
  type Priority,
  type Upgrade,
} from './schemas.ts';

/** Redondeo a centavos para evitar errores de coma flotante en sumas. */
export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function sum(values: number[]): number {
  return round2(values.reduce((acc, v) => acc + v, 0));
}

export const lineTotal = (e: Pick<Equipment, 'price' | 'quantity'>) => round2(e.price * e.quantity);

export type ProjectScope = string | 'all';

export function inScope<T extends { projectId: string | null }>(rows: T[], scope: ProjectScope): T[] {
  if (scope === 'all') return rows;
  return rows.filter((r) => r.projectId === scope);
}

/** Equipamiento actual (sin los equipos reemplazados por un upgrade). */
export const active = (rows: Equipment[]) => rows.filter((e) => !e.retired);
export const ownedOf = (rows: Equipment[]) => rows.filter((e) => !e.retired && e.owned);
export const missingOf = (rows: Equipment[]) => rows.filter((e) => !e.retired && !e.owned);

/** Costo de una meta de upgrade: precio × cantidad del equipo que mejora. */
export function upgradeCost(u: Upgrade, equipment: Map<string, Equipment> | Equipment[]): number {
  const map = equipment instanceof Map ? equipment : new Map(equipment.map((e) => [e.id, e]));
  const qty = map.get(u.equipmentId)?.quantity ?? 1;
  return round2(u.price * qty);
}

/** Metas de upgrade de los equipos de un alcance. */
export function upgradesInScope(data: Pick<Dataset, 'upgrades' | 'equipment'>, scope: ProjectScope): Upgrade[] {
  if (scope === 'all') return data.upgrades;
  const ids = new Set(data.equipment.filter((e) => e.projectId === scope).map((e) => e.id));
  return data.upgrades.filter((u) => ids.has(u.equipmentId));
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
  /** El equipo fue reemplazado por un upgrade. */
  replaced: boolean;
  /** Este equipo es el resultado de un upgrade. */
  isUpgrade: boolean;
}

/**
 * El historial se arma a partir de dos fuentes, sin duplicar datos:
 *  - Equipos que tengo (o tuve, si fueron reemplazados) marcados como compra.
 *  - Gastos registrados manualmente (envíos, instalación, servicios, etc.).
 */
export function buildHistory(equipment: Equipment[], expenses: Expense[], upgrades: Upgrade[] = []): HistoryEntry[] {
  const upgradeResults = new Set(upgrades.filter((u) => u.done && u.resultEquipmentId).map((u) => u.resultEquipmentId));
  const fromEquipment: HistoryEntry[] = equipment
    .filter((e) => e.owned && e.countsAsPurchase && e.price * e.quantity > 0)
    .map((e) => ({
      id: `equipment:${e.id}`,
      kind: 'equipo' as const,
      refId: e.id,
      projectId: e.projectId,
      date: e.acquiredAt ?? e.createdAt.slice(0, 10),
      description: e.name,
      detail: e.detail,
      categoryId: e.categoryId,
      supplierId: e.supplierId,
      quantity: e.quantity,
      unitPrice: e.price,
      amount: lineTotal(e),
      replaced: e.retired,
      isUpgrade: upgradeResults.has(e.id),
    }));
  const fromExpenses: HistoryEntry[] = expenses.map((x) => ({
    id: `expense:${x.id}`,
    kind: 'gasto' as const,
    refId: x.id,
    projectId: x.projectId,
    date: x.date,
    description: x.description,
    detail: x.notes,
    categoryId: x.categoryId,
    supplierId: x.supplierId,
    quantity: 1,
    unitPrice: x.amount,
    amount: round2(x.amount),
    replaced: false,
    isUpgrade: false,
  }));
  return [...fromEquipment, ...fromExpenses].sort(
    (a, b) => b.date.localeCompare(a.date) || a.description.localeCompare(b.description),
  );
}

/* ------------------------------------------------------------------ */
/* Estadísticas                                                        */
/* ------------------------------------------------------------------ */

export interface Stats {
  budget: number;
  totalRegistered: number;
  ownedCount: number;
  ownedUnits: number;
  missingCount: number;
  missingUnits: number;
  purchasesCount: number;
  inventoryValue: number;
  pendingCost: number;
  invested: number;
  expensesTotal: number;
  upgradesCount: number;
  upgradesCost: number;
  upgradesDone: number;
  available: number;
  /** presupuesto - invertido - lo que falta (negativo = falta dinero) */
  balanceAfterPending: number;
  /** Ídem, contando también las metas de upgrade. */
  balanceWithUpgrades: number;
  shortfall: number;
  projectedTotal: number;
  completionByCount: number;
  completionByMoney: number;
  budgetUsedPct: number;
  urgentCount: number;
  urgentCost: number;
}

export function computeStats(data: Dataset, scope: ProjectScope): Stats {
  const equipment = inScope(data.equipment, scope);
  const expenses = inScope(data.expenses, scope);
  const upgrades = upgradesInScope(data, scope);
  const projects = scope === 'all' ? data.projects : data.projects.filter((p) => p.id === scope);
  const byId = new Map(data.equipment.map((e) => [e.id, e]));

  const owned = ownedOf(equipment);
  const missing = missingOf(equipment);
  const history = buildHistory(equipment, expenses);
  const openUpgrades = upgrades.filter((u) => !u.done);

  const budget = sum(projects.map((p) => p.budget));
  const inventoryValue = sum(owned.map(lineTotal));
  const pendingCost = sum(missing.map(lineTotal));
  const invested = sum(history.map((h) => h.amount));
  const upgradesCost = sum(openUpgrades.map((u) => upgradeCost(u, byId)));
  const urgent = missing.filter((e) => e.priority === 'urgente');
  const denomCount = owned.length + missing.length;
  const denomMoney = invested + pendingCost;
  const balanceAfterPending = round2(budget - invested - pendingCost);

  return {
    budget,
    totalRegistered: denomCount,
    ownedCount: owned.length,
    ownedUnits: owned.reduce((a, e) => a + e.quantity, 0),
    missingCount: missing.length,
    missingUnits: missing.reduce((a, e) => a + e.quantity, 0),
    purchasesCount: history.length,
    inventoryValue,
    pendingCost,
    invested,
    expensesTotal: sum(expenses.map((e) => e.amount)),
    upgradesCount: openUpgrades.length,
    upgradesCost,
    upgradesDone: upgrades.filter((u) => u.done).length,
    available: round2(budget - invested),
    balanceAfterPending,
    balanceWithUpgrades: round2(balanceAfterPending - upgradesCost),
    shortfall: balanceAfterPending < 0 && budget > 0 ? -balanceAfterPending : 0,
    projectedTotal: round2(invested + pendingCost),
    completionByCount: denomCount === 0 ? 0 : owned.length / denomCount,
    completionByMoney: denomMoney === 0 ? (owned.length > 0 ? 1 : 0) : invested / denomMoney,
    budgetUsedPct: budget > 0 ? invested / budget : 0,
    urgentCount: urgent.length,
    urgentCost: sum(urgent.map(lineTotal)),
  };
}

/* ------------------------------------------------------------------ */
/* Agrupaciones                                                        */
/* ------------------------------------------------------------------ */

export interface CategoryProgress {
  category: Category;
  owned: number;
  total: number;
  missingCost: number;
  ownedValue: number;
}

/** Avance por categoría (sólo categorías con algún equipo). */
export function categoryProgress(equipment: Equipment[], categories: Category[]): CategoryProgress[] {
  const current = active(equipment);
  return categories
    .map((category) => {
      const rows = current.filter((e) => e.categoryId === category.id);
      return {
        category,
        owned: rows.filter((e) => e.owned).length,
        total: rows.length,
        missingCost: sum(rows.filter((e) => !e.owned).map(lineTotal)),
        ownedValue: sum(rows.filter((e) => e.owned).map(lineTotal)),
      };
    })
    .filter((c) => c.total > 0);
}

export interface CategoryAmount {
  categoryId: string;
  name: string;
  color: string;
  amount: number;
  count: number;
}

export function amountByCategory(rows: { categoryId: string | null; amount: number }[], categories: Category[]): CategoryAmount[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const acc = new Map<string, CategoryAmount>();
  for (const r of rows) {
    const key = r.categoryId ?? 'none';
    const cat = r.categoryId ? byId.get(r.categoryId) : undefined;
    const cur = acc.get(key) ?? { categoryId: key, name: cat?.name ?? 'Sin categoría', color: cat?.color ?? '#71717a', amount: 0, count: 0 };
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

/** Lo que falta (y opcionalmente las metas de upgrade) agrupado por prioridad. */
export function byPriority(equipment: Equipment[], upgrades: Upgrade[] = [], allEquipment: Equipment[] = equipment): PriorityAmount[] {
  const missing = missingOf(equipment);
  const map = new Map(allEquipment.map((e) => [e.id, e]));
  const open = upgrades.filter((u) => !u.done);
  let cumulative = 0;
  return PRIORITIES.map((priority) => {
    const m = missing.filter((e) => e.priority === priority);
    const u = open.filter((x) => x.priority === priority);
    const amount = round2(sum(m.map(lineTotal)) + sum(u.map((x) => upgradeCost(x, map))));
    cumulative = round2(cumulative + amount);
    return { priority, count: m.length + u.length, amount, cumulative };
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

export function priceTrend(equipmentId: string, history: PriceEntry[]): PriceTrend {
  const entries = history
    .filter((h) => h.equipmentId === equipmentId)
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
  const byItem = new Map<string, PriceEntry[]>();
  for (const h of history) {
    const list = byItem.get(h.equipmentId) ?? [];
    list.push(h);
    byItem.set(h.equipmentId, list);
  }
  const changes: PriceChange[] = [];
  for (const list of byItem.values()) {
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

export function comparePriority(a: Priority, b: Priority) {
  return PRIORITY_RANK[a] - PRIORITY_RANK[b];
}
