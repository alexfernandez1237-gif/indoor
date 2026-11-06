import { round2, sum } from './calc.ts';
import type { Batch, PowerLine } from './schemas.ts';

export type BatchParams = Pick<
  Batch,
  | 'durationWeeks'
  | 'method'
  | 'plants'
  | 'yieldPerPlant'
  | 'totalYield'
  | 'pricePerUnit'
  | 'variancePct'
  | 'kwhPrice'
  | 'powerLines'
  | 'costLines'
  | 'amortize'
  | 'amortizeBatches'
  | 'actualYield'
  | 'actualPricePerUnit'
>;

export interface Scenario {
  key: 'bajo' | 'esperado' | 'alto';
  label: string;
  yield: number;
  revenue: number;
  profit: number;
  margin: number;
}

export interface PowerCost {
  line: PowerLine;
  kwh: number;
  cost: number;
}

export interface BatchResult {
  days: number;
  expectedYield: number;
  revenue: number;
  power: PowerCost[];
  kwh: number;
  electricity: number;
  supplies: number;
  amortization: number;
  totalCost: number;
  /** Ganancia sin amortizar el equipo (ingreso − electricidad − insumos). */
  operatingProfit: number;
  /** Ganancia neta (descuenta también la amortización si está activa). */
  profit: number;
  margin: number;
  costPerUnit: number;
  breakEvenUnits: number;
  monthlyProfit: number;
  /** Tandas necesarias para recuperar lo invertido en equipamiento (null si no hay ganancia). */
  paybackBatches: number | null;
  scenarios: Scenario[];
  actual: { yield: number; revenue: number; profit: number; diffVsExpected: number } | null;
}

export function expectedYield(b: Pick<Batch, 'method' | 'plants' | 'yieldPerPlant' | 'totalYield'>): number {
  return round2(b.method === 'planta' ? b.plants * b.yieldPerPlant : b.totalYield);
}

/**
 * Calcula la proyección económica de una tanda.
 * @param equipmentInvested dinero invertido en el equipamiento (base de amortización y recupero).
 */
export function computeBatch(b: BatchParams, equipmentInvested: number): BatchResult {
  const days = b.durationWeeks * 7;
  const yieldExp = expectedYield(b);
  const revenue = round2(yieldExp * b.pricePerUnit);

  const power = b.powerLines.map((line) => {
    const kwh = (line.watts * line.hoursPerDay * days) / 1000;
    return { line, kwh: round2(kwh), cost: round2(kwh * b.kwhPrice) };
  });
  const kwh = round2(power.reduce((a, p) => a + p.kwh, 0));
  const electricity = sum(power.map((p) => p.cost));
  const supplies = sum(b.costLines.map((c) => c.amount));
  const amortization = b.amortize && b.amortizeBatches > 0 ? round2(equipmentInvested / b.amortizeBatches) : 0;
  const totalCost = round2(electricity + supplies + amortization);
  const operatingProfit = round2(revenue - electricity - supplies);
  const profit = round2(revenue - totalCost);

  const v = Math.min(Math.max(b.variancePct, 0), 90) / 100;
  const scenario = (key: Scenario['key'], label: string, factor: number): Scenario => {
    const y = round2(yieldExp * factor);
    const r = round2(y * b.pricePerUnit);
    const p = round2(r - totalCost);
    return { key, label, yield: y, revenue: r, profit: p, margin: r > 0 ? p / r : 0 };
  };

  const actual =
    b.actualYield !== null && b.actualYield !== undefined
      ? (() => {
          const price = b.actualPricePerUnit ?? b.pricePerUnit;
          const r = round2(b.actualYield * price);
          return { yield: b.actualYield, revenue: r, profit: round2(r - totalCost), diffVsExpected: yieldExp > 0 ? b.actualYield / yieldExp - 1 : 0 };
        })()
      : null;

  return {
    days,
    expectedYield: yieldExp,
    revenue,
    power,
    kwh,
    electricity,
    supplies,
    amortization,
    totalCost,
    operatingProfit,
    profit,
    margin: revenue > 0 ? profit / revenue : 0,
    costPerUnit: yieldExp > 0 ? round2(totalCost / yieldExp) : 0,
    breakEvenUnits: b.pricePerUnit > 0 ? round2(totalCost / b.pricePerUnit) : 0,
    monthlyProfit: days > 0 ? round2((profit / days) * 30) : 0,
    paybackBatches: operatingProfit > 0 && equipmentInvested > 0 ? equipmentInvested / operatingProfit : null,
    scenarios: [scenario('bajo', 'Conservador', 1 - v), scenario('esperado', 'Esperado', 1), scenario('alto', 'Optimista', 1 + v)],
    actual,
  };
}
