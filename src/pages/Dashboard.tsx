import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Boxes,
  Check,
  CircleCheck,
  Coins,
  History,
  Package,
  PiggyBank,
  Plus,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  Target,
  Wallet,
} from 'lucide-react';
import { useData } from '../store/DataProvider.tsx';
import { Card, CardHeader, ProgressBar, SegmentedBar, StatCard } from '../components/ui/Card.tsx';
import { Button } from '../components/ui/Button.tsx';
import { CategoryChip, PriorityBadge } from '../components/ui/Badge.tsx';
import { EmptyState, PageHeader } from '../components/ui/Layout.tsx';
import { CategoryBars } from '../components/charts/CategoryBars.tsx';
import { MonthlyBars } from '../components/charts/MonthlyBars.tsx';
import { ItemForm } from '../components/forms/ItemForm.tsx';
import { PendingForm } from '../components/forms/PendingForm.tsx';
import { PurchaseDialog } from '../components/forms/PurchaseDialog.tsx';
import { ars, formatDate, num, pct } from '../lib/format.ts';
import {
  amountByCategory,
  buildHistory,
  comparePriority,
  computeStats,
  inScope,
  monthlySpending,
  pendingTotal,
} from '../../shared/calc.ts';
import type { PendingItem } from '../../shared/schemas.ts';

export function Dashboard() {
  const { data, scope, activeProject, categoryById, setScope } = useData();
  const navigate = useNavigate();
  const [itemOpen, setItemOpen] = useState(false);
  const [pendingOpen, setPendingOpen] = useState(false);
  const [buying, setBuying] = useState<PendingItem | null>(null);

  const stats = useMemo(() => computeStats(data, scope), [data, scope]);
  const history = useMemo(() => buildHistory(inScope(data.items, scope), inScope(data.expenses, scope)), [data, scope]);
  const byCategory = useMemo(() => amountByCategory(history, data.categories), [history, data.categories]);
  const monthly = useMemo(() => monthlySpending(history, 12), [history]);
  const nextPurchases = useMemo(
    () =>
      inScope(data.pending, scope)
        .filter((p) => p.status === 'pendiente')
        .sort((a, b) => comparePriority(a.priority, b.priority) || pendingTotal(b) - pendingTotal(a))
        .slice(0, 6),
    [data.pending, scope],
  );
  const projectsProgress = useMemo(
    () => data.projects.map((p) => ({ project: p, stats: computeStats(data, p.id) })),
    [data],
  );

  const isEmpty = stats.inventoryCount === 0 && stats.pendingCount === 0 && stats.purchasesCount === 0;
  const hasBudget = stats.budget > 0;

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Dashboard"
        description={activeProject ? `Proyecto: ${activeProject.name}` : 'Resumen de todos los proyectos'}
        actions={
          <>
            <Button icon={ShoppingCart} onClick={() => setPendingOpen(true)}>
              Agregar pendiente
            </Button>
            <Button variant="primary" icon={Plus} onClick={() => setItemOpen(true)}>
              Agregar equipo
            </Button>
          </>
        }
      />

      {isEmpty && (
        <Card className="mb-6">
          <EmptyState
            icon={Boxes}
            title="Empezá a registrar tu instalación"
            description="Cargá el equipamiento que ya tenés y armá la lista de lo que te falta comprar. Los totales, el presupuesto y el avance se calculan solos."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button icon={ShoppingCart} onClick={() => setPendingOpen(true)}>
                  Agregar pendiente
                </Button>
                <Button variant="primary" icon={Plus} onClick={() => setItemOpen(true)}>
                  Agregar equipo
                </Button>
              </div>
            }
          />
        </Card>
      )}

      {/* Avance + presupuesto */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <Card className="relative overflow-hidden p-5 lg:col-span-3">
          <div
            className="pointer-events-none absolute inset-0"
            style={{ background: 'radial-gradient(420px circle at 100% 0%, var(--accent-soft), transparent 70%)' }}
            aria-hidden
          />
          <div className="relative">
            <div className="flex items-center gap-2 text-[13px] text-fg-2">
              <Target size={14} className="text-accent" />
              Equipamiento completado
            </div>
            <div className="mt-3 flex items-end gap-3">
              <span className="text-5xl font-semibold tracking-tight text-fg sm:text-6xl">{pct(stats.completionByCount)}</span>
              <span className="mb-2 text-sm text-fg-3">
                {stats.inventoryCount} de {stats.totalRegistered} elementos
              </span>
            </div>
            <ProgressBar value={stats.completionByCount} className="mt-5" height={10} />
            <div className="mt-5 grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-3">
              <MiniStat label="Avance por inversión" value={pct(stats.completionByMoney)} />
              <MiniStat label="Pendientes urgentes" value={`${stats.urgentCount} · ${ars(stats.urgentCost)}`} />
              <MiniStat label="Unidades en inventario" value={num(stats.inventoryUnits)} className="hidden sm:block" />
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
                    { key: 'pen', label: 'Pendiente', value: stats.pendingCost, color: 'var(--chart-2)' },
                    { key: 'free', label: 'Libre', value: Math.max(0, stats.balanceAfterPending), color: 'var(--chart-track)', ink: 'var(--text-2)' },
                  ]}
                />
              </div>
              <div className="mt-4 rounded-lg border border-line bg-surface-2 px-3 py-2.5 text-sm">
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
              <p className="text-sm text-fg-3">
                Definí un presupuesto máximo para comparar lo invertido y lo que falta contra tu límite.
              </p>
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
        <StatCard label="Total registrados" value={num(stats.totalRegistered)} sub="Inventario + pendientes" icon={Boxes} />
        <StatCard label="Equipamiento que tengo" value={num(stats.inventoryCount)} sub={`${num(stats.inventoryUnits)} unidades`} icon={Package} tone="accent" />
        <StatCard label="Pendientes de compra" value={num(stats.pendingCount)} sub={`${num(stats.pendingUnits)} unidades`} icon={ShoppingCart} tone="warning" />
        <StatCard label="Compras realizadas" value={num(stats.purchasesCount)} sub={`${stats.boughtFromListCount} desde la lista`} icon={Receipt} />
        <StatCard label="Valor del equipamiento" value={ars(stats.inventoryValue)} sub="Lo que vale lo que tenés" icon={Coins} />
        <StatCard label="Necesario para completar" value={ars(stats.pendingCost)} sub="Costo de lo pendiente" icon={ShoppingBag} tone="warning" />
        <StatCard label="Dinero invertido" value={ars(stats.invested)} sub={`${ars(stats.expensesTotal)} en otros gastos`} icon={CircleCheck} tone="accent" />
        <StatCard
          label={hasBudget ? 'Disponible del presupuesto' : 'Proyección total'}
          value={hasBudget ? ars(stats.available) : ars(stats.projectedTotal)}
          sub={hasBudget ? `${pct(stats.budgetUsedPct)} usado` : 'Invertido + pendiente'}
          icon={PiggyBank}
          tone={hasBudget && stats.available < 0 ? 'danger' : 'default'}
        />
      </div>

      {/* Gráficos */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Inversión por categoría" description="Equipos comprados y gastos registrados" />
          <div className="px-4 pb-5 sm:px-5">
            {byCategory.length ? (
              <CategoryBars data={byCategory} />
            ) : (
              <p className="py-10 text-center text-sm text-fg-3">Todavía no hay compras registradas.</p>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title="Gasto mensual" description="Últimos 12 meses" />
          <div className="px-2 pb-4 sm:px-3">
            {history.length ? <MonthlyBars data={monthly} /> : <p className="py-10 text-center text-sm text-fg-3">Sin datos todavía.</p>}
          </div>
        </Card>
      </div>

      {/* Listas */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Próximas compras"
            description="Ordenadas por prioridad"
            icon={ShoppingCart}
            action={
              <Link to="/pendientes" className="flex items-center gap-1 text-xs text-fg-3 hover:text-fg">
                Ver todo <ArrowRight size={12} />
              </Link>
            }
          />
          {nextPurchases.length === 0 ? (
            <p className="px-5 pb-8 pt-4 text-center text-sm text-fg-3">
              {stats.boughtFromListCount > 0 ? '¡Compraste todo lo de tu lista! 🎉' : 'Tu lista de compras está vacía.'}
            </p>
          ) : (
            <ul className="divide-y divide-line border-t border-line">
              {nextPurchases.map((p) => (
                <li key={p.id} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <Link to={`/pendientes?open=${p.id}`} className="block truncate text-sm text-fg hover:underline">
                      {p.name}
                    </Link>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <PriorityBadge priority={p.priority} />
                      <CategoryChip category={categoryById.get(p.categoryId)} className="hidden sm:inline-flex" />
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="tabular text-sm font-medium">{ars(pendingTotal(p))}</div>
                    <div className="text-xs text-fg-3">
                      {p.quantity} × {ars(p.estimatedUnitPrice)}
                    </div>
                  </div>
                  <Button size="sm" variant="subtle" icon={Check} onClick={() => setBuying(p)} aria-label={`Marcar ${p.name} como comprado`}>
                    <span className="hidden sm:inline">Comprado</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Últimas compras"
            icon={History}
            action={
              <Link to="/historial" className="flex items-center gap-1 text-xs text-fg-3 hover:text-fg">
                Ver historial <ArrowRight size={12} />
              </Link>
            }
          />
          {history.length === 0 ? (
            <p className="px-5 pb-8 pt-4 text-center text-sm text-fg-3">Todavía no registraste compras.</p>
          ) : (
            <ul className="divide-y divide-line border-t border-line">
              {history.slice(0, 6).map((h) => (
                <li key={h.id} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                  <span className="w-20 shrink-0 text-xs text-fg-3">{formatDate(h.date)}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-fg">{h.description}</div>
                    <div className="truncate text-xs text-fg-3">
                      {h.kind === 'gasto' ? 'Gasto' : (categoryById.get(h.categoryId ?? '')?.name ?? 'Equipo')}
                      {h.fromPending && ' · desde la lista'}
                    </div>
                  </div>
                  <span className="tabular text-sm font-medium">{ars(h.amount)}</span>
                </li>
              ))}
            </ul>
          )}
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
                    {ars(s.invested)} invertido · {ars(s.pendingCost)} pendiente
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <ItemForm open={itemOpen} onClose={() => setItemOpen(false)} />
      <PendingForm open={pendingOpen} onClose={() => setPendingOpen(false)} />
      <PurchaseDialog pending={buying} onClose={() => setBuying(null)} />
    </div>
  );
}

function MiniStat({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className={className}>
      <div className="text-[11px] text-fg-3">{label}</div>
      <div className="tabular mt-0.5 truncate text-sm font-medium text-fg">{value}</div>
    </div>
  );
}
