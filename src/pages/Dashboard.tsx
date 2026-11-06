import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Boxes,
  Calculator,
  CircleCheck,
  CircleDashed,
  Coins,
  PiggyBank,
  Plus,
  Receipt,
  Rocket,
  ShoppingBag,
  Sprout,
  Wallet,
} from 'lucide-react';
import { useData } from '../store/DataProvider.tsx';
import { Card, CardHeader, ProgressBar, ProgressRing, SegmentedBar, StatCard } from '../components/ui/Card.tsx';
import { Button } from '../components/ui/Button.tsx';
import { CategoryIcon, PRIORITY_COLORS } from '../components/ui/Badge.tsx';
import { EmptyState, PageHeader } from '../components/ui/Layout.tsx';
import { CategoryBars } from '../components/charts/CategoryBars.tsx';
import { MonthlyBars } from '../components/charts/MonthlyBars.tsx';
import { EquipmentForm } from '../components/forms/EquipmentForm.tsx';
import { CheckButton } from '../components/equipment/CheckButton.tsx';
import { useEquipmentActions } from '../components/equipment/useEquipmentActions.tsx';
import { revenueSegments } from '../components/production/BatchResults.tsx';
import { useEquipmentInvested } from './Production.tsx';
import { ars, num, pct } from '../lib/format.ts';
import { cn } from '../lib/cn.ts';
import {
  amountByCategory,
  buildHistory,
  categoryProgress,
  comparePriority,
  computeStats,
  inScope,
  lineTotal,
  missingOf,
  monthlySpending,
  upgradeCost,
  upgradesInScope,
} from '../../shared/calc.ts';
import { computeBatch } from '../../shared/production.ts';
import { PRIORITY_LABELS } from '../../shared/schemas.ts';

export function Dashboard() {
  const { data, scope, activeProject, setScope } = useData();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const actions = useEquipmentActions();
  const investedFor = useEquipmentInvested();

  const stats = useMemo(() => computeStats(data, scope), [data, scope]);
  const equipment = useMemo(() => inScope(data.equipment, scope), [data.equipment, scope]);
  const history = useMemo(() => buildHistory(equipment, inScope(data.expenses, scope), data.upgrades), [equipment, data.expenses, data.upgrades, scope]);
  const byCategory = useMemo(() => amountByCategory(history, data.categories), [history, data.categories]);
  const monthly = useMemo(() => monthlySpending(history, 12), [history]);
  const progress = useMemo(() => categoryProgress(equipment, data.categories), [equipment, data.categories]);
  const next = useMemo(
    () => missingOf(equipment).sort((a, b) => comparePriority(a.priority, b.priority) || lineTotal(b) - lineTotal(a)).slice(0, 6),
    [equipment],
  );
  const byId = useMemo(() => new Map(data.equipment.map((e) => [e.id, e])), [data.equipment]);
  const upgrades = useMemo(
    () =>
      upgradesInScope(data, scope)
        .filter((u) => !u.done)
        .sort((a, b) => comparePriority(a.priority, b.priority))
        .slice(0, 3),
    [data, scope],
  );
  const latestBatch = useMemo(() => {
    const list = data.batches.filter((b) => scope === 'all' || b.projectId === scope || b.projectId === null);
    const b = [...list].sort((x, y) => y.updatedAt.localeCompare(x.updatedAt))[0];
    return b ? { batch: b, result: computeBatch(b, investedFor(b.projectId)) } : null;
  }, [data.batches, scope, investedFor]);
  const projectsProgress = useMemo(() => data.projects.map((p) => ({ project: p, stats: computeStats(data, p.id) })), [data]);

  const isEmpty = stats.totalRegistered === 0 && stats.purchasesCount === 0;
  const hasBudget = stats.budget > 0;

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Dashboard"
        description={activeProject ? `Proyecto: ${activeProject.name}` : 'Resumen de todos los proyectos'}
        actions={
          <>
            <Button icon={Calculator} onClick={() => navigate('/produccion/nueva')}>
              Calcular tanda
            </Button>
            <Button variant="primary" icon={Plus} onClick={() => setAdding(true)}>
              Agregar equipo
            </Button>
          </>
        }
      />

      {isEmpty && (
        <Card className="mb-5">
          <EmptyState
            icon={Boxes}
            title="Empezá a armar tu lista de equipamiento"
            description="Anotá lo que ya tenés y lo que te falta. Después lo vas marcando a medida que lo conseguís: el avance, lo invertido y lo que falta se calculan solos."
            action={
              <Button variant="primary" icon={Plus} onClick={() => navigate('/equipamiento')}>
                Ir a Equipamiento
              </Button>
            }
          />
        </Card>
      )}

      {/* Avance + presupuesto */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <Card className="relative overflow-hidden p-5 sm:p-6 lg:col-span-3">
          <div
            className="pointer-events-none absolute inset-0"
            style={{ background: 'radial-gradient(520px circle at 0% 0%, var(--accent-soft), transparent 70%)' }}
            aria-hidden
          />
          <div className="relative flex flex-col items-center gap-6 sm:flex-row sm:items-center">
            <ProgressRing value={stats.completionByCount} size={156} stroke={12}>
              <span className="text-4xl font-semibold tracking-tight">{pct(stats.completionByCount)}</span>
              <span className="text-[11px] text-fg-3">completado</span>
            </ProgressRing>
            <div className="w-full min-w-0 flex-1">
              <div className="text-[13px] text-fg-2">Equipamiento completado</div>
              <div className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">
                {stats.ownedCount} de {stats.totalRegistered} conseguidos
              </div>
              <p className="mt-1 text-sm text-fg-3">
                {stats.missingCount === 0
                  ? stats.totalRegistered > 0
                    ? '¡Tenés todo lo que anotaste!'
                    : 'Todavía no anotaste equipamiento.'
                  : `Te faltan ${stats.missingCount} ${stats.missingCount === 1 ? 'cosa' : 'cosas'} por ${ars(stats.pendingCost)}.`}
              </p>
              <div className="mt-4 space-y-1.5">
                <div className="flex justify-between text-xs text-fg-3">
                  <span>Avance por inversión</span>
                  <span className="tabular text-fg-2">{pct(stats.completionByMoney)}</span>
                </div>
                <ProgressBar value={stats.completionByMoney} height={6} color="var(--chart-3)" />
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" variant="subtle" iconRight={ArrowRight} onClick={() => navigate('/equipamiento?tab=falta')}>
                  Ver lo que falta
                </Button>
                {stats.urgentCount > 0 && (
                  <span className="inline-flex h-8 items-center gap-1.5 rounded-md bg-danger-soft px-2.5 text-xs text-fg-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-danger" />
                    {stats.urgentCount} urgente{stats.urgentCount > 1 ? 's' : ''} · {ars(stats.urgentCost)}
                  </span>
                )}
              </div>
            </div>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[13px] text-fg-2">
              <Wallet size={14} className="text-fg-3" />
              Presupuesto
            </div>
            <Link to="/presupuesto" className="flex items-center gap-1 text-xs text-fg-3 hover:text-fg">
              Ver detalle <ArrowRight size={12} />
            </Link>
          </div>
          {hasBudget ? (
            <>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl font-semibold tracking-tight">{ars(stats.budget)}</span>
                <span className="text-xs text-fg-3">máximo</span>
              </div>
              <div className="mt-4">
                <SegmentedBar
                  total={Math.max(stats.budget, stats.projectedTotal)}
                  segments={[
                    { key: 'inv', label: 'Invertido', value: stats.invested, color: 'var(--chart-1)' },
                    { key: 'pen', label: 'Falta', value: stats.pendingCost, color: 'var(--chart-2)' },
                    { key: 'free', label: 'Libre', value: Math.max(0, stats.balanceAfterPending), color: 'var(--chart-track)', ink: 'var(--text-2)' },
                  ]}
                />
              </div>
              <div className="mt-4 rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-sm">
                {stats.shortfall > 0 ? (
                  <span className="text-fg-2">
                    Para completar todo te faltan <strong className="text-danger">{ars(stats.shortfall)}</strong> sobre tu presupuesto.
                  </span>
                ) : (
                  <span className="text-fg-2">
                    Completando todo te quedarían <strong className="text-accent">{ars(stats.balanceAfterPending)}</strong> libres.
                  </span>
                )}
              </div>
            </>
          ) : (
            <div className="mt-4 space-y-3">
              <p className="text-sm text-fg-3">Definí un presupuesto máximo para comparar lo invertido y lo que falta contra tu límite.</p>
              <Button size="sm" icon={PiggyBank} onClick={() => navigate('/presupuesto')}>
                Definir presupuesto
              </Button>
              <div className="grid grid-cols-2 gap-3 border-t border-line pt-3">
                <MiniStat label="Invertido" value={ars(stats.invested)} />
                <MiniStat label="Falta comprar" value={ars(stats.pendingCost)} />
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* KPIs */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Total registrados" value={num(stats.totalRegistered)} sub="Lo que tengo + lo que falta" icon={Boxes} />
        <StatCard label="Lo tengo" value={num(stats.ownedCount)} sub={`${num(stats.ownedUnits)} unidades`} icon={CircleCheck} tone="accent" />
        <StatCard label="Me falta" value={num(stats.missingCount)} sub={`${num(stats.missingUnits)} unidades`} icon={CircleDashed} tone="warning" />
        <StatCard label="Compras realizadas" value={num(stats.purchasesCount)} sub={`${stats.upgradesDone} ${stats.upgradesDone === 1 ? 'upgrade completado' : 'upgrades completados'}`} icon={Receipt} />
        <StatCard label="Valor del equipamiento" value={ars(stats.inventoryValue)} sub="Lo que vale lo que tenés" icon={Coins} tone="info" />
        <StatCard label="Necesario para completar" value={ars(stats.pendingCost)} sub="Costo de lo que falta" icon={ShoppingBag} tone="warning" />
        <StatCard label="Dinero invertido" value={ars(stats.invested)} sub={`${ars(stats.expensesTotal)} en otros gastos`} icon={PiggyBank} tone="accent" />
        <StatCard label="Upgrades planeados" value={ars(stats.upgradesCost)} sub={`${stats.upgradesCount} ${stats.upgradesCount === 1 ? 'meta' : 'metas'}`} icon={Rocket} />
      </div>

      {/* Avance por categoría + próximo a conseguir */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Avance por categoría" description="Cuánto tenés de cada parte de la instalación" />
          {progress.length === 0 ? (
            <p className="px-5 pt-2 pb-8 text-center text-sm text-fg-3">Cuando anotes equipamiento vas a ver el avance de cada categoría.</p>
          ) : (
            <div className="grid grid-cols-1 gap-1 px-2 pb-3 sm:grid-cols-2 sm:px-3">
              {progress.map((p) => {
                const done = p.owned === p.total;
                return (
                  <button
                    key={p.category.id}
                    type="button"
                    onClick={() => navigate(`/equipamiento?categoria=${p.category.id}`)}
                    className="flex items-center gap-3 rounded-xl border border-transparent p-2.5 text-left transition-colors hover:border-line hover:bg-surface-2/60"
                  >
                    <CategoryIcon category={p.category} size={34} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[13px] font-medium text-fg">{p.category.name}</span>
                        <span className={cn('tabular shrink-0 text-xs', done ? 'text-accent' : 'text-fg-3')}>
                          {p.owned}/{p.total}
                        </span>
                      </div>
                      <ProgressBar value={p.total ? p.owned / p.total : 0} height={5} className="mt-1.5" color={p.category.color} />
                      <div className="mt-1 text-[11px] text-fg-3">{done ? 'Completo' : `Falta ${ars(p.missingCost)}`}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader
            title="Próximo a conseguir"
            description="Marcalo cuando lo tengas"
            action={
              <Link to="/equipamiento?tab=falta" className="flex items-center gap-1 text-xs text-fg-3 hover:text-fg">
                Ver todo <ArrowRight size={12} />
              </Link>
            }
          />
          {next.length === 0 ? (
            <p className="px-5 pt-2 pb-8 text-center text-sm text-fg-3">
              {stats.ownedCount > 0 ? '¡No te falta nada! 🎉' : 'Tu lista de lo que falta está vacía.'}
            </p>
          ) : (
            <ul className="divide-y divide-line border-t border-line">
              {next.map((e) => (
                <li key={e.id} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                  <CheckButton checked={false} onToggle={() => void actions.toggleOwned(e)} label={`Marcar ${e.name} como conseguido`} disabled={actions.busy === e.id} />
                  <div className="min-w-0 flex-1">
                    <Link to={`/equipamiento?open=${e.id}`} className="block truncate text-sm text-fg hover:underline">
                      {e.name}
                    </Link>
                    <div className="flex items-center gap-1.5 text-[11px] text-fg-3">
                      <span className="h-1.5 w-1.5 rounded-full" style={{ background: PRIORITY_COLORS[e.priority] }} />
                      {PRIORITY_LABELS[e.priority]}
                      {e.quantity > 1 && ` · ×${e.quantity}`}
                    </div>
                  </div>
                  <span className={cn('tabular text-sm', e.price > 0 ? 'font-medium' : 'text-fg-3')}>{e.price > 0 ? ars(lineTotal(e)) : '—'}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Upgrades + producción */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Metas de upgrade"
            icon={Rocket}
            iconColor="var(--chart-4)"
            description={stats.upgradesCount ? `${stats.upgradesCount} ${stats.upgradesCount === 1 ? 'meta' : 'metas'} · ${ars(stats.upgradesCost)}` : undefined}
            action={
              <Link to="/equipamiento?tab=upgrades" className="flex items-center gap-1 text-xs text-fg-3 hover:text-fg">
                Ver todas <ArrowRight size={12} />
              </Link>
            }
          />
          {upgrades.length === 0 ? (
            <div className="px-5 pt-1 pb-6 text-sm text-fg-3">
              Poné metas para mejorar lo que ya tenés (por ejemplo, pasar a una luz más potente).
              <div className="mt-3">
                <Button size="sm" icon={Rocket} onClick={() => navigate('/equipamiento?tab=upgrades&new=upgrade')}>
                  Nueva meta
                </Button>
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-line border-t border-line">
              {upgrades.map((u) => (
                <li key={u.id}>
                  <Link to={`/equipamiento?open=${u.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2/60 sm:px-5">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11px] text-fg-3">{byId.get(u.equipmentId)?.name}</div>
                      <div className="flex items-center gap-1.5 text-sm text-fg">
                        <ArrowRight size={12} className="shrink-0 text-[var(--chart-4)]" />
                        <span className="truncate">{u.name}</span>
                      </div>
                    </div>
                    <span className="tabular text-sm font-medium">{ars(upgradeCost(u, byId))}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="relative overflow-hidden">
          <CardHeader
            title="Producción estimada"
            icon={Sprout}
            iconColor="var(--accent)"
            description={latestBatch ? latestBatch.batch.name : undefined}
            action={
              <Link to="/produccion" className="flex items-center gap-1 text-xs text-fg-3 hover:text-fg">
                Ver producción <ArrowRight size={12} />
              </Link>
            }
          />
          {latestBatch ? (
            <Link to={`/produccion/${latestBatch.batch.id}`} className="block px-4 pb-5 sm:px-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <div className="text-xs text-fg-3">{latestBatch.result.profit < 0 ? 'Pérdida por tanda' : 'Ganancia por tanda'}</div>
                  <div className={cn('text-3xl font-semibold tracking-tight', latestBatch.result.profit < 0 && 'text-danger')}>{ars(latestBatch.result.profit)}</div>
                </div>
                <div className="text-right text-xs text-fg-3">
                  <div>
                    Margen <span className={cn('font-semibold', latestBatch.result.profit < 0 ? 'text-danger' : 'text-accent')}>{pct(latestBatch.result.margin)}</span>
                  </div>
                  <div className="mt-0.5">≈ {ars(latestBatch.result.monthlyProfit)} por mes</div>
                </div>
              </div>
              <div className="mt-4">
                <SegmentedBar segments={revenueSegments(latestBatch.result)} total={Math.max(latestBatch.result.revenue, latestBatch.result.totalCost)} height={10} />
              </div>
            </Link>
          ) : (
            <div className="px-5 pt-1 pb-6 text-sm text-fg-3">
              Estimá cuánto podés producir por tanda y cuánta ganancia te quedaría, descontando luz e insumos.
              <div className="mt-3">
                <Button size="sm" icon={Calculator} onClick={() => navigate('/produccion/nueva')}>
                  Calcular una tanda
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Gráficos */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Inversión por categoría" description="Equipos comprados y gastos registrados" />
          <div className="px-4 pb-5 sm:px-5">
            {byCategory.length ? <CategoryBars data={byCategory} /> : <p className="py-10 text-center text-sm text-fg-3">Todavía no hay compras registradas.</p>}
          </div>
        </Card>
        <Card>
          <CardHeader title="Gasto mensual" description="Últimos 12 meses" />
          <div className="px-2 pb-4 sm:px-3">
            {history.length ? <MonthlyBars data={monthly} /> : <p className="py-10 text-center text-sm text-fg-3">Sin datos todavía.</p>}
          </div>
        </Card>
      </div>

      {scope === 'all' && data.projects.length > 1 && (
        <Card className="mt-4">
          <CardHeader title="Avance por proyecto" />
          <ul className="divide-y divide-line border-t border-line">
            {projectsProgress.map(({ project, stats: s }) => (
              <li key={project.id}>
                <button
                  type="button"
                  onClick={() => setScope(project.id)}
                  className="flex w-full flex-col gap-2 px-4 py-3 text-left transition-colors hover:bg-surface-2 sm:flex-row sm:items-center sm:gap-4 sm:px-5"
                >
                  <span className="flex min-w-0 items-center gap-2 sm:w-56">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: project.color }} />
                    <span className="truncate text-sm text-fg">{project.name}</span>
                  </span>
                  <span className="flex flex-1 items-center gap-3">
                    <ProgressBar value={s.completionByCount} className="flex-1" height={6} color={project.color} />
                    <span className="tabular w-10 text-right text-xs text-fg-2">{pct(s.completionByCount)}</span>
                  </span>
                  <span className="tabular text-xs text-fg-3 sm:w-80 sm:text-right sm:whitespace-nowrap">
                    {ars(s.invested)} invertido · {ars(s.pendingCost)} falta
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <EquipmentForm open={adding} onClose={() => setAdding(false)} />
      {actions.dialogs}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[11px] text-fg-3">{label}</div>
      <div className="tabular mt-0.5 truncate text-sm font-medium text-fg">{value}</div>
    </div>
  );
}
