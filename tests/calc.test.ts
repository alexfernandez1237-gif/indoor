import { describe, expect, it } from 'vitest';
import {
  amountByCategory,
  buildHistory,
  byPriority,
  categoryProgress,
  computeStats,
  monthlySpending,
  priceChanges,
  priceTrend,
} from '../shared/calc.ts';
import { computeBatch, expectedYield, type BatchParams } from '../shared/production.ts';
import type { Dataset, Equipment, Upgrade } from '../shared/schemas.ts';

const ts = '2026-01-01T00:00:00.000Z';

function eq(p: Partial<Equipment>): Equipment {
  return {
    id: 'e', projectId: 'p1', categoryId: 'c1', name: 'Equipo', detail: '', quantity: 1, price: 0, owned: true,
    priority: 'media', acquiredAt: '2026-10-10', supplierId: null, url: '', notes: '', countsAsPurchase: true,
    retired: false, hasPhoto: false, createdAt: ts, updatedAt: ts, ...p,
  };
}

function upg(p: Partial<Upgrade>): Upgrade {
  return {
    id: 'u', equipmentId: 'e1', name: 'Mejor', detail: '', price: 0, priority: 'media', supplierId: null, url: '', notes: '',
    done: false, doneAt: null, resultEquipmentId: null, createdAt: ts, updatedAt: ts, ...p,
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
  equipment: [
    eq({ id: 'e1', quantity: 2, price: 100_000 }),
    eq({ id: 'e2', price: 50_000, countsAsPurchase: false, categoryId: 'c2' }),
    eq({ id: 'e3', projectId: 'p2', price: 150_000, acquiredAt: '2026-11-02' }),
    eq({ id: 'm1', owned: false, acquiredAt: null, quantity: 3, price: 100_000, priority: 'urgente' }),
    eq({ id: 'm2', owned: false, acquiredAt: null, price: 400_000, priority: 'baja', categoryId: 'c2' }),
    eq({ id: 'm3', owned: false, acquiredAt: null, projectId: 'p2', price: 100_000, priority: 'alta' }),
    // Equipo reemplazado por un upgrade: suma a lo invertido pero no al equipamiento actual
    eq({ id: 'old', price: 20_000, retired: true, acquiredAt: '2026-09-01' }),
  ],
  upgrades: [upg({ id: 'u1', equipmentId: 'e1', price: 180_000, priority: 'alta' }), upg({ id: 'u2', equipmentId: 'old', done: true })],
  expenses: [
    { id: 'x1', projectId: 'p1', date: '2026-11-03', description: 'Envío', amount: 10_000, categoryId: null, supplierId: null, notes: '', createdAt: ts, updatedAt: ts },
  ],
  priceHistory: [
    { id: 'h1', equipmentId: 'm1', price: 90_000, date: '2026-10-01', note: '', createdAt: ts },
    { id: 'h2', equipmentId: 'm1', price: 100_000, date: '2026-11-01', note: '', createdAt: ts },
    { id: 'h3', equipmentId: 'm2', price: 400_000, date: '2026-11-01', note: '', createdAt: ts },
  ],
  notes: [],
  batches: [],
};

describe('computeStats', () => {
  it('calcula los totales de un proyecto', () => {
    const s = computeStats(data, 'p1');
    expect(s.ownedCount).toBe(2);
    expect(s.ownedUnits).toBe(3);
    expect(s.missingCount).toBe(2);
    expect(s.totalRegistered).toBe(4);
    expect(s.inventoryValue).toBe(250_000);
    expect(s.pendingCost).toBe(700_000);
    // invertido = equipos que cuentan como compra (incluye el reemplazado) + gastos
    expect(s.invested).toBe(230_000);
    expect(s.purchasesCount).toBe(3);
    expect(s.upgradesCount).toBe(1);
    expect(s.upgradesCost).toBe(360_000); // 180.000 × 2 unidades
    expect(s.upgradesDone).toBe(1);
    expect(s.available).toBe(770_000);
    expect(s.balanceAfterPending).toBe(70_000);
    expect(s.balanceWithUpgrades).toBe(-290_000);
    expect(s.completionByCount).toBeCloseTo(0.5);
    expect(s.urgentCost).toBe(300_000);
  });

  it('suma todos los proyectos y detecta el faltante', () => {
    const all = computeStats(data, 'all');
    expect(all.budget).toBe(1_200_000);
    expect(all.invested).toBe(380_000);
    const p2 = computeStats(data, 'p2');
    expect(p2.balanceAfterPending).toBe(-50_000);
    expect(p2.shortfall).toBe(50_000);
  });

  it('maneja proyectos vacíos', () => {
    const s = computeStats({ ...data, equipment: [], expenses: [], upgrades: [] }, 'p1');
    expect(s.completionByCount).toBe(0);
    expect(s.completionByMoney).toBe(0);
  });
});

describe('agrupaciones', () => {
  it('arma el historial ordenado por fecha, marcando reemplazados', () => {
    const h = buildHistory(data.equipment, data.expenses, data.upgrades);
    expect(h.map((x) => x.id)).toEqual(['expense:x1', 'equipment:e3', 'equipment:e1', 'equipment:old']);
    expect(h.find((x) => x.refId === 'old')?.replaced).toBe(true);
  });

  it('avance por categoría', () => {
    const c = categoryProgress(data.equipment.filter((e) => e.projectId === 'p1'), data.categories);
    expect(c.map((x) => [x.category.id, x.owned, x.total, x.missingCost])).toEqual([
      ['c1', 1, 2, 300_000],
      ['c2', 1, 2, 400_000],
    ]);
  });

  it('agrupa por categoría', () => {
    const byCat = amountByCategory(buildHistory(data.equipment, data.expenses), data.categories);
    expect(byCat[0]).toMatchObject({ categoryId: 'c1', amount: 370_000 });
    expect(byCat[1]).toMatchObject({ categoryId: 'none', amount: 10_000 });
  });

  it('acumula por prioridad (con y sin upgrades)', () => {
    const p1 = data.equipment.filter((e) => e.projectId === 'p1');
    expect(byPriority(p1).map((x) => x.amount)).toEqual([300_000, 0, 0, 400_000]);
    const withUpg = byPriority(p1, data.upgrades, data.equipment);
    expect(withUpg.map((x) => x.amount)).toEqual([300_000, 360_000, 0, 400_000]);
    expect(withUpg.at(-1)?.cumulative).toBe(1_060_000);
  });

  it('agrupa el gasto mensual', () => {
    const m = monthlySpending(buildHistory(data.equipment, data.expenses), 3, new Date(2026, 10, 15));
    expect(m.map((x) => x.key)).toEqual(['2026-09', '2026-10', '2026-11']);
    expect(m.map((x) => x.amount)).toEqual([20_000, 200_000, 160_000]);
  });

  it('calcula tendencias de precio', () => {
    const t = priceTrend('m1', data.priceHistory);
    expect(t.diff).toBe(10_000);
    expect(t.pct).toBeCloseTo(0.1111, 3);
    expect(priceChanges(data.priceHistory)).toHaveLength(1);
  });
});

describe('producción por tanda', () => {
  const base: BatchParams = {
    durationWeeks: 10,
    method: 'planta',
    plants: 4,
    yieldPerPlant: 100,
    totalYield: 0,
    pricePerUnit: 1000,
    variancePct: 20,
    kwhPrice: 100,
    powerLines: [
      { id: 'a', name: 'Luz', watts: 200, hoursPerDay: 12 },
      { id: 'b', name: 'Extractor', watts: 50, hoursPerDay: 24 },
    ],
    costLines: [{ id: 'c', name: 'Insumos', amount: 50_000 }],
    amortize: true,
    amortizeBatches: 10,
    actualYield: null,
    actualPricePerUnit: null,
  };

  it('calcula producción, costos y ganancia', () => {
    const r = computeBatch(base, 500_000);
    expect(r.days).toBe(70);
    expect(r.expectedYield).toBe(400);
    expect(r.revenue).toBe(400_000);
    // (200×12 + 50×24) × 70 / 1000 = 252 kWh
    expect(r.kwh).toBe(252);
    expect(r.electricity).toBe(25_200);
    expect(r.supplies).toBe(50_000);
    expect(r.amortization).toBe(50_000);
    expect(r.totalCost).toBe(125_200);
    expect(r.profit).toBe(274_800);
    expect(r.operatingProfit).toBe(324_800);
    expect(r.margin).toBeCloseTo(0.687);
    expect(r.costPerUnit).toBe(313);
    expect(r.breakEvenUnits).toBe(125.2);
    expect(r.monthlyProfit).toBeCloseTo(117_771.43, 1);
    expect(r.paybackBatches).toBeCloseTo(500_000 / 324_800);
    expect(r.scenarios.map((s) => s.yield)).toEqual([320, 400, 480]);
    expect(r.scenarios[0].profit).toBe(194_800);
  });

  it('producción total y resultado real', () => {
    expect(expectedYield({ method: 'total', plants: 0, yieldPerPlant: 0, totalYield: 1500 })).toBe(1500);
    const r = computeBatch({ ...base, amortize: false, actualYield: 300, actualPricePerUnit: 1200 }, 0);
    expect(r.amortization).toBe(0);
    expect(r.paybackBatches).toBeNull();
    expect(r.actual).toEqual({ yield: 300, revenue: 360_000, profit: 360_000 - 75_200, diffVsExpected: -0.25 });
  });

  it('detecta pérdidas', () => {
    const r = computeBatch({ ...base, pricePerUnit: 100 }, 500_000);
    expect(r.profit).toBeLessThan(0);
    expect(r.paybackBatches).toBeNull();
  });
});
