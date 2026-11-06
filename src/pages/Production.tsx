import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calculator, CalendarDays, Copy, Download, Pencil, Plus, Sprout, Trash2 } from 'lucide-react';
import { useData } from '../store/DataProvider.tsx';
import { Card, SegmentedBar } from '../components/ui/Card.tsx';
import { Button } from '../components/ui/Button.tsx';
import { Tag } from '../components/ui/Badge.tsx';
import { EmptyState, PageHeader } from '../components/ui/Layout.tsx';
import { ActionMenu } from '../components/ui/Menu.tsx';
import { useConfirm } from '../components/ui/Confirm.tsx';
import { useToast } from '../components/ui/Toast.tsx';
import { qty, revenueSegments } from '../components/production/BatchResults.tsx';
import { api } from '../lib/api.ts';
import { ars, formatDate, pct } from '../lib/format.ts';
import { cn } from '../lib/cn.ts';
import { exportBatches } from '../lib/exports.ts';
import { handleSubmitError } from '../lib/validation.ts';
import { computeStats } from '../../shared/calc.ts';
import { computeBatch } from '../../shared/production.ts';
import { BATCH_STATUS_LABELS, type Batch, type BatchStatus } from '../../shared/schemas.ts';

const STATUS_COLORS: Record<BatchStatus, string> = {
  planificada: 'var(--text-3)',
  en_curso: 'var(--info)',
  finalizada: 'var(--accent)',
};

export function useEquipmentInvested() {
  const { data } = useData();
  return useMemo(() => {
    const cache = new Map<string, number>();
    return (projectId: string | null) => {
      const key = projectId ?? 'all';
      if (!cache.has(key)) cache.set(key, computeStats(data, key).invested);
      return cache.get(key) ?? 0;
    };
  }, [data]);
}

export function Production() {
  const { data, scope, projectById, refresh } = useData();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const investedFor = useEquipmentInvested();

  const batches = useMemo(
    () =>
      data.batches
        .filter((b) => scope === 'all' || b.projectId === scope || b.projectId === null)
        .map((b) => ({ batch: b, result: computeBatch(b, investedFor(b.projectId)) }))
        .sort((a, b) => b.batch.createdAt.localeCompare(a.batch.createdAt)),
    [data.batches, scope, investedFor],
  );

  const duplicate = async (b: Batch) => {
    try {
      const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = b;
      const created = await api.create('batches', { ...rest, name: `${b.name} (copia)`.slice(0, 80), status: 'planificada', actualYield: null, actualPricePerUnit: null });
      await refresh();
      toast.success('Tanda duplicada');
      navigate(`/produccion/${created.id}`);
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    }
  };

  const remove = async (b: Batch) => {
    if (!(await confirm({ title: 'Eliminar tanda', message: `¿Eliminar “${b.name}”?`, confirmLabel: 'Eliminar', danger: true }))) return;
    try {
      await api.remove('batches', b.id);
      await refresh();
      toast.success('Tanda eliminada');
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    }
  };

  const avgProfit = batches.length ? batches.reduce((a, b) => a + b.result.profit, 0) / batches.length : 0;
  const best = batches.reduce<(typeof batches)[number] | null>((acc, b) => (!acc || b.result.profit > acc.result.profit ? b : acc), null);

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Producción"
        description="Estimá la producción de cada tanda y cuánta ganancia te quedaría."
        actions={
          <>
            {batches.length > 0 && (
              <Button icon={Download} onClick={() => exportBatches(batches.map((b) => b.batch), data, (b) => investedFor(b.projectId))}>
                <span className="hidden sm:inline">Exportar CSV</span>
                <span className="sm:hidden">CSV</span>
              </Button>
            )}
            <Button variant="primary" icon={Plus} onClick={() => navigate('/produccion/nueva')}>
              Nueva tanda
            </Button>
          </>
        }
      />

      {batches.length === 0 ? (
        <Card>
          <EmptyState
            icon={Calculator}
            title="Calculá tu primera tanda"
            description="Cargá cuántas plantas vas a tener, el rendimiento estimado, el precio por gramo (o la unidad que uses), el consumo eléctrico y los insumos. Te mostramos la ganancia, el margen, distintos escenarios y en cuántas tandas recuperás lo invertido en equipamiento."
            action={
              <Button variant="primary" icon={Plus} onClick={() => navigate('/produccion/nueva')}>
                Nueva tanda
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Summary label="Tandas calculadas" value={String(batches.length)} />
            <Summary label="Ganancia promedio por tanda" value={ars(avgProfit)} negative={avgProfit < 0} />
            <Summary label="Mejor tanda" value={best ? ars(best.result.profit) : '—'} sub={best?.batch.name} negative={(best?.result.profit ?? 0) < 0} />
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {batches.map(({ batch: b, result: r }) => (
              <Card
                key={b.id}
                onClick={() => navigate(`/produccion/${b.id}`)}
                className="group cursor-pointer p-5 transition-[border-color,transform] duration-200 hover:-translate-y-px hover:border-line-strong"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-accent-soft text-accent">
                      <Sprout size={17} />
                    </span>
                    <div className="min-w-0">
                      <h3 className="truncate text-[15px] font-semibold tracking-tight">{b.name}</h3>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-3">
                        <span className="inline-flex items-center gap-1">
                          <span className="h-1.5 w-1.5 rounded-full" style={{ background: STATUS_COLORS[b.status] }} />
                          {BATCH_STATUS_LABELS[b.status]}
                        </span>
                        <span>· {b.durationWeeks} semanas</span>
                        {b.startDate && (
                          <span className="inline-flex items-center gap-1">
                            · <CalendarDays size={11} /> {formatDate(b.startDate)}
                          </span>
                        )}
                        {b.projectId && scope === 'all' && <Tag>{projectById.get(b.projectId)?.name}</Tag>}
                      </div>
                    </div>
                  </div>
                  <div onClick={(e) => e.stopPropagation()}>
                    <ActionMenu
                      items={[
                        { label: 'Editar', icon: Pencil, onClick: () => navigate(`/produccion/${b.id}`) },
                        { label: 'Duplicar', icon: Copy, onClick: () => void duplicate(b) },
                        { label: 'Eliminar', icon: Trash2, onClick: () => void remove(b), danger: true, separatorBefore: true },
                      ]}
                    />
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <div className="text-xs text-fg-3">{r.profit < 0 ? 'Pérdida estimada' : 'Ganancia estimada'}</div>
                    <div className={cn('text-3xl font-semibold tracking-tight', r.profit < 0 ? 'text-danger' : 'text-fg')}>{ars(r.profit)}</div>
                  </div>
                  <div className="text-right text-xs text-fg-3">
                    <div>
                      Margen <span className={cn('font-semibold', r.profit < 0 ? 'text-danger' : 'text-accent')}>{pct(r.margin)}</span>
                    </div>
                    <div className="mt-0.5">
                      {qty(r.expectedYield, b.unit)} · {ars(r.revenue)}
                    </div>
                  </div>
                </div>
                <div className="mt-4">
                  <SegmentedBar segments={revenueSegments(r)} total={Math.max(r.revenue, r.totalCost)} height={10} />
                </div>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Summary({ label, value, sub, negative }: { label: string; value: string; sub?: string; negative?: boolean }) {
  return (
    <Card className="p-4">
      <div className="text-[13px] text-fg-2">{label}</div>
      <div className={cn('mt-1.5 text-xl font-semibold tracking-tight', negative && 'text-danger')}>{value}</div>
      {sub && <div className="mt-0.5 truncate text-xs text-fg-3">{sub}</div>}
    </Card>
  );
}
