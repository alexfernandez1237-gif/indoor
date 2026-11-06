import { describe, expect, it } from 'vitest';
import {
  amountByCategory,
  buildHistory,
  computeStats,
  monthlySpending,
  pendingByPriority,
  priceChanges,
  priceTrend,
} from '../shared/calc.ts';
import type { Dataset, InventoryItem, PendingItem } from '../shared/schemas.ts';

const ts = '2026-01-01T00:00:00.000Z';

function item(p: Partial<InventoryItem>): InventoryItem {
  return {
    id: 'i', projectId: 'p1', categoryId: 'c1', name: 'Item', brand: '', model: '', quantity: 1, unitPrice: 0,
    acquiredAt: '2026-10-10', condition: 'nuevo', location: '', notes: '', supplierId: null, countsAsPurchase: true,
    pendingId: null, hasPhoto: false, createdAt: ts, updatedAt: ts, ...p,
  };
}

function pending(p: Partial<PendingItem>): PendingItem {
  return {
    id: 'p', projectId: 'p1', categoryId: 'c1', name: 'Pend', description: '', quantity: 1, estimatedUnitPrice: 0,
    priority: 'media', status: 'pendiente', supplierId: null, url: '', notes: '', actualUnitPrice: null,
    purchasedAt: null, inventoryItemId: null, createdAt: ts, updatedAt: ts, ...p,
  };
}

const data: Dataset = {
  projects: [
    { id: 'p1', name: 'A', description: '', color: '#000000', budget: 1_000_000, createdAt: ts, updatedAt: ts },
    { id: 'p2', name: 'B', description: '', color: '#000000', budget: 200_000, createdAt: ts, updatedAt: ts },
  ],
  categories: [
    { id: 'c1', name: 'Luz', color: '#ffffff', icon: 'Box', isDefault: true, sortOrder: 0, createdAt: ts, updatedAt: ts },
    { id: 'c2', name: 'Aire', color: '#eeeeee', icon: 'Box', isDefault: true, sortOrder: 1, createdAt: ts, updatedAt: ts },
  ],
  suppliers: [],
  items: [
    item({ id: 'i1', quantity: 2, unitPrice: 100_000 }),
    item({ id: 'i2', unitPrice: 50_000, countsAsPurchase: false, categoryId: 'c2' }),
    item({ id: 'i3', projectId: 'p2', unitPrice: 150_000, acquiredAt: '2026-11-02' }),
  ],
  pending: [
    pending({ id: 'q1', quantity: 3, estimatedUnitPrice: 100_000, priority: 'urgente' }),
    pending({ id: 'q2', estimatedUnitPrice: 400_000, priority: 'baja' }),
    pending({ id: 'q3', estimatedUnitPrice: 999_999, status: 'descartado' }),
    pending({ id: 'q4', projectId: 'p2', estimatedUnitPrice: 100_000, priority: 'alta' }),
  ],
  expenses: [
    { id: 'e1', projectId: 'p1', date: '2026-11-03', description: 'Envío', amount: 10_000, categoryId: null, supplierId: null, notes: '', createdAt: ts, updatedAt: ts },
  ],
  priceHistory: [
    { id: 'h1', pendingId: 'q1', price: 90_000, date: '2026-10-01', note: '', createdAt: ts },
    { id: 'h2', pendingId: 'q1', price: 100_000, date: '2026-11-01', note: '', createdAt: ts },
    { id: 'h3', pendingId: 'q2', price: 400_000, date: '2026-11-01', note: '', createdAt: ts },
  ],
  notes: [],
};

describe('computeStats', () => {
  it('calcula los totales de un proyecto', () => {
    const s = computeStats(data, 'p1');
    expect(s.budget).toBe(1_000_000);
    expect(s.inventoryCount).toBe(2);
    expect(s.inventoryUnits).toBe(3);
    expect(s.inventoryValue).toBe(250_000);
    expect(s.pendingCount).toBe(2);
    expect(s.pendingCost).toBe(700_000);
    // invertido = equipos que cuentan como compra + gastos
    expect(s.invested).toBe(210_000);
    expect(s.equipmentSpent).toBe(200_000);
    expect(s.expensesTotal).toBe(10_000);
    expect(s.purchasesCount).toBe(2);
    expect(s.available).toBe(790_000);
    expect(s.balanceAfterPending).toBe(90_000);
    expect(s.shortfall).toBe(0);
    expect(s.totalRegistered).toBe(4);
    expect(s.completionByCount).toBeCloseTo(0.5);
    expect(s.completionByMoney).toBeCloseTo(210_000 / 910_000);
    expect(s.urgentCost).toBe(300_000);
    expect(s.discardedCount).toBe(1);
  });

  it('suma todos los proyectos y detecta el faltante', () => {
    const s = computeStats(data, 'all');
    expect(s.budget).toBe(1_200_000);
    expect(s.invested).toBe(360_000);
    expect(s.pendingCost).toBe(800_000);
    expect(s.balanceAfterPending).toBe(40_000);
    const p2 = computeStats(data, 'p2');
    expect(p2.balanceAfterPending).toBe(-50_000);
    expect(p2.shortfall).toBe(50_000);
  });

  it('maneja proyectos vacíos', () => {
    const s = computeStats({ ...data, items: [], pending: [], expenses: [] }, 'p1');
    expect(s.completionByCount).toBe(0);
    expect(s.completionByMoney).toBe(0);
  });
});

describe('agrupaciones', () => {
  it('arma el historial ordenado por fecha', () => {
    const h = buildHistory(data.items, data.expenses);
    expect(h.map((x) => x.id)).toEqual(['expense:e1', 'item:i3', 'item:i1']);
  });

  it('agrupa por categoría', () => {
    const h = buildHistory(data.items, data.expenses);
    const byCat = amountByCategory(h, data.categories);
    expect(byCat[0]).toMatchObject({ categoryId: 'c1', amount: 350_000 });
    expect(byCat[1]).toMatchObject({ categoryId: 'none', amount: 10_000 });
  });

  it('acumula pendientes por prioridad', () => {
    const r = pendingByPriority(data.pending.filter((p) => p.projectId === 'p1'));
    expect(r.map((x) => x.amount)).toEqual([300_000, 0, 0, 400_000]);
    expect(r.at(-1)?.cumulative).toBe(700_000);
  });

  it('agrupa el gasto mensual', () => {
    const h = buildHistory(data.items, data.expenses);
    const m = monthlySpending(h, 3, new Date(2026, 10, 15));
    expect(m.map((x) => x.key)).toEqual(['2026-09', '2026-10', '2026-11']);
    expect(m.map((x) => x.amount)).toEqual([0, 200_000, 160_000]);
  });

  it('calcula tendencias de precio', () => {
    const t = priceTrend('q1', data.priceHistory);
    expect(t.diff).toBe(10_000);
    expect(t.pct).toBeCloseTo(0.1111, 3);
    const changes = priceChanges(data.priceHistory);
    expect(changes).toHaveLength(1);
    expect(changes[0].previous).toBe(90_000);
  });
});
