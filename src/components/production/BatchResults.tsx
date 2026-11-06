import { CircleAlert, Clock, Gauge, Scale, TrendingUp, Zap } from 'lucide-react';
import { Card, SegmentedBar } from '../ui/Card.tsx';
import { ars, num, pct } from '../../lib/format.ts';
import { cn } from '../../lib/cn.ts';
import { UNIT_LABELS, type Unit } from '../../../shared/schemas.ts';
import type { BatchResult } from '../../../shared/production.ts';

export const qty = (n: number, unit: Unit) => `${num(Math.round(n * 100) / 100)} ${UNIT_LABELS[unit].short}`;

/** Colores de la composición del ingreso (paleta validada: azul, naranja, violeta, verde). */
export const COST_COLORS = {
  electricity: 'var(--chart-3)',
  supplies: 'var(--chart-2)',
  amortization: 'var(--chart-4)',
  profit: 'var(--chart-1)',
};

export function revenueSegments(r: BatchResult) {
  return [
    { key: 'elec', label: 'Electricidad', value: r.electricity, color: COST_COLORS.electricity },
    { key: 'sup', label: 'Insumos', value: r.supplies, color: COST_COLORS.supplies },
    ...(r.amortization > 0 ? [{ key: 'amo', label: 'Amortización', value: r.amortization, color: COST_COLORS.amortization }] : []),
    { key: 'profit', label: r.profit >= 0 ? 'Ganancia' : 'Pérdida', value: Math.max(0, r.profit), color: COST_COLORS.profit },
  ];
}

export function BatchResults({ r, unit, equipmentInvested }: { r: BatchResult; unit: Unit; equipmentInvested: number }) {
  const loss = r.profit < 0;
  const empty = r.expectedYield === 0;
  return (
    <div className="space-y-4">
      <Card className="relative overflow-hidden p-5">
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: `radial-gradient(380px circle at 100% 0%, ${loss ? 'var(--danger-soft)' : 'var(--accent-soft)'}, transparent 70%)` }}
          aria-hidden
        />
        <div className="relative">
          <div className="text-[13px] text-fg-2">{loss ? 'Pérdida estimada por tanda' : 'Ganancia estimada por tanda'}</div>
          <div className={cn('mt-1 text-4xl font-semibold tracking-tight sm:text-5xl', loss ? 'text-danger' : 'text-fg')}>{ars(r.profit)}</div>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-fg-3">
            <span>
              Margen <strong className={cn('font-semibold', loss ? 'text-danger' : 'text-accent')}>{pct(r.margin)}</strong>
            </span>
            <span>
              ≈ <strong className="font-semibold text-fg-2">{ars(r.monthlyProfit)}</strong> por mes
            </span>
          </div>

          <div className="mt-5">
            <div className="mb-2 flex justify-between text-xs text-fg-3">
              <span>Destino del ingreso</span>
              <span className="tabular">{ars(r.revenue)}</span>
            </div>
            <SegmentedBar segments={revenueSegments(r)} total={Math.max(r.revenue, r.totalCost)} height={26} />
          </div>
          {loss && !empty && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-fg-2">
              <CircleAlert size={14} className="mt-px shrink-0 text-danger" />
              Los costos superan al ingreso estimado. Para cubrirlos necesitás producir al menos {qty(r.breakEvenUnits, unit)}.
            </div>
          )}
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Metric icon={Scale} label="Producción estimada" value={qty(r.expectedYield, unit)} sub={`Ingreso ${ars(r.revenue)}`} />
        <Metric icon={Gauge} label="Costo total" value={ars(r.totalCost)} sub={r.expectedYield > 0 ? `${ars(r.costPerUnit)} por ${UNIT_LABELS[unit].short}` : '—'} />
        <Metric icon={Zap} label="Electricidad" value={ars(r.electricity)} sub={`${num(Math.round(r.kwh))} kWh en ${r.days} días`} />
        <Metric icon={TrendingUp} label="Punto de equilibrio" value={qty(r.breakEvenUnits, unit)} sub="Para cubrir los costos" />
      </div>

      <Card className="p-4">
        <div className="mb-3 flex items-center gap-2 text-[13px] text-fg-2">
          <Clock size={14} className="text-fg-3" />
          Recupero de la inversión
        </div>
        {equipmentInvested <= 0 ? (
          <p className="text-sm text-fg-3">Cuando cargues lo que invertiste en equipamiento vas a ver en cuántas tandas lo recuperás.</p>
        ) : r.paybackBatches === null ? (
          <p className="text-sm text-fg-3">Con estos números la tanda no deja ganancia operativa, así que la inversión de {ars(equipmentInvested)} no se recupera.</p>
        ) : (
          <div>
            <div className="text-2xl font-semibold tracking-tight">
              {r.paybackBatches < 1 ? 'Menos de 1 tanda' : `${num(Math.ceil(r.paybackBatches * 10) / 10)} tandas`}
            </div>
            <p className="mt-1 text-xs text-fg-3">
              Para recuperar {ars(equipmentInvested)} invertidos, con una ganancia operativa de {ars(r.operatingProfit)} por tanda (≈ {num(Math.ceil((r.paybackBatches * r.days) / 30))} meses).
            </p>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="px-4 pt-4 pb-2 text-[13px] text-fg-2">Escenarios</div>
        <div className="grid grid-cols-3 divide-x divide-line border-t border-line">
          {r.scenarios.map((s) => (
            <div key={s.key} className={cn('px-3 py-3 sm:px-4', s.key === 'esperado' && 'bg-surface-2/60')}>
              <div className="text-[11px] text-fg-3">{s.label}</div>
              <div className="tabular mt-1 text-sm text-fg-2">{qty(s.yield, unit)}</div>
              <div className={cn('tabular mt-0.5 text-sm font-semibold', s.profit < 0 ? 'text-danger' : 'text-fg')}>{ars(s.profit)}</div>
            </div>
          ))}
        </div>
      </Card>

      {r.actual && (
        <Card className="p-4">
          <div className="text-[13px] text-fg-2">Resultado real</div>
          <div className="mt-2 grid grid-cols-3 gap-3 text-sm">
            <div>
              <div className="text-[11px] text-fg-3">Producción</div>
              <div className="tabular font-medium">{qty(r.actual.yield, unit)}</div>
            </div>
            <div>
              <div className="text-[11px] text-fg-3">Ganancia</div>
              <div className={cn('tabular font-medium', r.actual.profit < 0 && 'text-danger')}>{ars(r.actual.profit)}</div>
            </div>
            <div>
              <div className="text-[11px] text-fg-3">vs. estimado</div>
              <div className={cn('tabular font-medium', r.actual.diffVsExpected < 0 ? 'text-danger' : 'text-accent')}>
                {r.actual.diffVsExpected > 0 ? '+' : ''}
                {pct(r.actual.diffVsExpected)}
              </div>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

function Metric({ icon: Icon, label, value, sub }: { icon: typeof Zap; label: string; value: string; sub?: string }) {
  return (
    <Card className="p-3.5">
      <div className="flex items-center gap-1.5 text-xs text-fg-3">
        <Icon size={13} />
        {label}
      </div>
      <div className="tabular mt-1.5 truncate text-base font-semibold tracking-tight text-fg">{value}</div>
      {sub && <div className="mt-0.5 truncate text-[11px] text-fg-3">{sub}</div>}
    </Card>
  );
}
