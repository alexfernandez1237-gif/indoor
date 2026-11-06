import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, CircleAlert, LineChart, Pencil, PiggyBank, Plus, Receipt, Trash2, TrendingDown, TrendingUp, X } from 'lucide-react';
import { useData } from '../store/DataProvider.tsx';
import { Card, CardHeader, SegmentedBar, StatCard } from '../components/ui/Card.tsx';
import { Button } from '../components/ui/Button.tsx';
import { PRIORITY_COLORS } from '../components/ui/Badge.tsx';
import { MoneyInput, Switch } from '../components/ui/Field.tsx';
import { EmptyState, PageHeader, td, th } from '../components/ui/Layout.tsx';
import { ActionMenu } from '../components/ui/Menu.tsx';
import { useConfirm } from '../components/ui/Confirm.tsx';
import { useToast } from '../components/ui/Toast.tsx';
import { ExpenseForm } from '../components/forms/SimpleForms.tsx';
import { PriceDialog } from '../components/forms/PriceDialog.tsx';
import { api } from '../lib/api.ts';
import { ars, formatDate, formatMoneyInput, parseMoney, pct } from '../lib/format.ts';
import { cn } from '../lib/cn.ts';
import { handleSubmitError } from '../lib/validation.ts';
import { computeStats, inScope, byPriority, upgradesInScope, priceChanges } from '../../shared/calc.ts';
import { PRIORITY_LABELS, type Expense, type Project } from '../../shared/schemas.ts';

export function Budget() {
  const { data, scope, activeProject, categoryById, projectById, refresh } = useData();
  const toast = useToast();
  const confirm = useConfirm();
  const [params, setParams] = useSearchParams();
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [pricesFor, setPricesFor] = useState<string | null>(null);

  useEffect(() => {
    if (params.get('new')) {
      setExpenseOpen(true);
      const next = new URLSearchParams(params);
      next.delete('new');
      setParams(next, { replace: true });
    }
  }, [params, setParams]);

  const stats = useMemo(() => computeStats(data, scope), [data, scope]);
  const [withUpgrades, setWithUpgrades] = useState(false);
  const priorities = useMemo(
    () => byPriority(inScope(data.equipment, scope), withUpgrades ? upgradesInScope(data, scope) : [], data.equipment),
    [data, scope, withUpgrades],
  );
  const expenses = useMemo(() => [...inScope(data.expenses, scope)].sort((a, b) => b.date.localeCompare(a.date)), [data.expenses, scope]);
  const changes = useMemo(() => {
    const ids = new Set(inScope(data.equipment, scope).map((p) => p.id));
    return priceChanges(data.priceHistory.filter((h) => ids.has(h.equipmentId))).slice(0, 12);
  }, [data.priceHistory, data.equipment, scope]);
  const pendingById = useMemo(() => new Map(data.equipment.map((p) => [p.id, p])), [data.equipment]);

  const hasBudget = stats.budget > 0;
  const needed = stats.pendingCost + (withUpgrades ? stats.upgradesCost : 0);
  const balance = withUpgrades ? stats.balanceWithUpgrades : stats.balanceAfterPending;
  const compareMax = Math.max(stats.available, needed, 1);

  const removeExpense = async (e: Expense) => {
    if (!(await confirm({ title: 'Eliminar gasto', message: `¿Eliminar “${e.description}” (${ars(e.amount)})?`, confirmLabel: 'Eliminar', danger: true }))) return;
    try {
      await api.remove('expenses', e.id);
      await refresh();
      toast.success('Gasto eliminado');
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    }
  };

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Presupuesto"
        description={activeProject ? `Proyecto: ${activeProject.name}` : 'Todos los proyectos · valores en pesos argentinos (ARS)'}
        actions={
          <Button variant="primary" icon={Plus} onClick={() => setExpenseOpen(true)}>
            Registrar gasto
          </Button>
        }
      />

      {/* Definición de presupuesto */}
      <Card className="mb-4">
        <CardHeader
          title="Presupuesto máximo"
          icon={PiggyBank}
          description={activeProject ? 'Límite de gasto para este proyecto.' : 'El presupuesto total es la suma de los presupuestos de cada proyecto.'}
        />
        <div className="border-t border-line">
          {(activeProject ? [activeProject] : data.projects).map((p) => (
            <BudgetRow key={p.id} project={p} showName={!activeProject} />
          ))}
          {!activeProject && data.projects.length > 1 && (
            <div className="flex items-center justify-between border-t border-line bg-surface-2/40 px-4 py-3 text-sm sm:px-5">
              <span className="text-fg-2">Presupuesto total</span>
              <span className="tabular font-semibold">{ars(stats.budget)}</span>
            </div>
          )}
        </div>
      </Card>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        <StatCard label="Presupuesto" value={hasBudget ? ars(stats.budget) : 'Sin definir'} icon={PiggyBank} />
        <StatCard label="Ya invertido" value={ars(stats.invested)} sub={hasBudget ? `${pct(stats.budgetUsedPct)} del presupuesto` : `${stats.purchasesCount} compras`} icon={Check} tone="accent" />
        <StatCard
          label="Disponible"
          value={hasBudget ? ars(stats.available) : '—'}
          sub={hasBudget ? 'Presupuesto − invertido' : 'Definí un presupuesto'}
          icon={TrendingDown}
          tone={hasBudget && stats.available < 0 ? 'danger' : 'default'}
        />
        <StatCard
          label="Necesario"
          value={ars(needed)}
          sub={withUpgrades ? `${stats.missingCount} faltantes + ${stats.upgradesCount} upgrades` : `Para ${stats.missingCount} faltantes`}
          icon={Receipt}
          tone="warning"
        />
        <StatCard
          className="col-span-2 lg:col-span-1"
          label={balance < 0 ? 'Te falta' : 'Te sobraría'}
          value={hasBudget ? ars(Math.abs(balance)) : '—'}
          sub={hasBudget ? (withUpgrades ? 'Comprando todo + upgrades' : 'Si comprás todo lo que falta') : 'Definí un presupuesto'}
          icon={balance < 0 ? CircleAlert : TrendingUp}
          tone={hasBudget ? (balance < 0 ? 'danger' : 'accent') : 'default'}
        />
      </div>

      <Card className="mt-4 flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <Switch
          checked={withUpgrades}
          onChange={setWithUpgrades}
          label="Incluir metas de upgrade en el cálculo"
          description={`${stats.upgradesCount} ${stats.upgradesCount === 1 ? 'meta planeada' : 'metas planeadas'} por ${ars(stats.upgradesCost)}`}
        />
      </Card>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Comparación disponible vs necesario */}
        <Card>
          <CardHeader title="Disponible vs. necesario" description="¿Alcanza el presupuesto para completar la instalación?" />
          <div className="space-y-5 px-4 pb-5 sm:px-5">
            {hasBudget ? (
              <>
                <CompareBar label="Presupuesto disponible" value={stats.available} max={compareMax} color="var(--chart-3)" />
                <CompareBar label={withUpgrades ? 'Necesario (faltantes + upgrades)' : 'Necesario para lo que falta'} value={needed} max={compareMax} color="var(--chart-2)" />
                <div
                  className={cn(
                    'flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-sm',
                    balance < 0 ? 'border-danger/30 bg-danger-soft' : 'border-accent/30 bg-accent-soft',
                  )}
                >
                  {balance < 0 ? <CircleAlert size={16} className="mt-0.5 shrink-0 text-danger" /> : <Check size={16} className="mt-0.5 shrink-0 text-accent" />}
                  <span className="text-fg-2">
                    {balance < 0 ? (
                      <>
                        Te faltan <strong className="text-fg">{ars(-balance)}</strong> para comprar todo{withUpgrades ? ' (incluyendo upgrades)' : ' lo que falta'}.
                      </>
                    ) : (
                      <>
                        Alcanza: después de comprar todo te quedarían <strong className="text-fg">{ars(balance)}</strong>.
                      </>
                    )}
                  </span>
                </div>
                <div>
                  <div className="mb-2 text-xs text-fg-3">Composición del presupuesto</div>
                  <SegmentedBar
                    total={Math.max(stats.budget, stats.invested + needed)}
                    segments={[
                      { key: 'inv', label: 'Invertido', value: stats.invested, color: 'var(--chart-1)' },
                      { key: 'pen', label: 'Lo que falta', value: stats.pendingCost, color: 'var(--chart-2)' },
                      ...(withUpgrades ? [{ key: 'upg', label: 'Upgrades', value: stats.upgradesCost, color: 'var(--chart-4)' }] : []),
                      { key: 'free', label: 'Libre', value: Math.max(0, balance), color: 'var(--chart-track)', ink: 'var(--text-2)' },
                    ]}
                  />
                  {balance < 0 && (
                    <p className="mt-2 text-xs text-fg-3">
                      La barra representa la proyección total ({ars(stats.invested + needed)}), que supera el presupuesto en {ars(-balance)}.
                    </p>
                  )}
                </div>
              </>
            ) : (
              <EmptyState
                icon={PiggyBank}
                title="Sin presupuesto definido"
                description="Cargá un presupuesto máximo arriba para comparar lo disponible con lo que necesitás."
                className="py-8"
              />
            )}
          </div>
        </Card>

        {/* Plan por prioridad */}
        <Card>
          <CardHeader
            title="Plan de compras por prioridad"
            description={`Costo acumulado de lo más urgente a lo menos urgente${withUpgrades ? ' (incluye upgrades)' : ''}`}
          />
          <div className="overflow-x-auto border-t border-line">
            <table className="w-full text-sm">
              <thead className="bg-surface-2/50">
                <tr>
                  <th className={th}>Prioridad</th>
                  <th className={cn(th, 'text-right')}>Elementos</th>
                  <th className={cn(th, 'text-right')}>Costo</th>
                  <th className={cn(th, 'text-right')}>Acumulado</th>
                  {hasBudget && <th className={cn(th, 'text-right')}>¿Alcanza?</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {priorities.map((p) => {
                  const fits = p.cumulative <= stats.available;
                  return (
                    <tr key={p.priority}>
                      <td className={td}>
                        <span className="flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full" style={{ background: PRIORITY_COLORS[p.priority] }} />
                          {PRIORITY_LABELS[p.priority]}
                        </span>
                      </td>
                      <td className={cn(td, 'tabular text-right text-fg-2')}>{p.count}</td>
                      <td className={cn(td, 'tabular text-right')}>{ars(p.amount)}</td>
                      <td className={cn(td, 'tabular text-right font-medium')}>{ars(p.cumulative)}</td>
                      {hasBudget && (
                        <td className={cn(td, 'text-right')}>
                          {p.count === 0 && p.amount === 0 ? (
                            <span className="text-fg-3">—</span>
                          ) : fits ? (
                            <span className="inline-flex items-center gap-1 text-xs text-accent">
                              <Check size={13} /> Sí
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-danger">
                              <X size={13} /> Faltan {ars(p.cumulative - stats.available)}
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Gastos */}
        <Card>
          <CardHeader
            title="Gastos registrados"
            icon={Receipt}
            description="Envíos, instalación y otros gastos que no son equipos"
            action={
              <Button size="sm" icon={Plus} onClick={() => setExpenseOpen(true)}>
                Nuevo
              </Button>
            }
          />
          {expenses.length === 0 ? (
            <p className="border-t border-line px-5 py-8 text-center text-sm text-fg-3">No registraste gastos adicionales.</p>
          ) : (
            <ul className="divide-y divide-line border-t border-line">
              {expenses.map((e) => (
                <li key={e.id} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                  <span className="w-20 shrink-0 text-xs text-fg-3">{formatDate(e.date)}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-fg">{e.description}</div>
                    <div className="truncate text-xs text-fg-3">
                      {[e.categoryId ? categoryById.get(e.categoryId)?.name : null, scope === 'all' ? projectById.get(e.projectId)?.name : null]
                        .filter(Boolean)
                        .join(' · ') || 'Gasto general'}
                    </div>
                  </div>
                  <span className="tabular text-sm font-medium">{ars(e.amount)}</span>
                  <ActionMenu
                    items={[
                      { label: 'Editar', icon: Pencil, onClick: () => setEditingExpense(e) },
                      { label: 'Eliminar', icon: Trash2, onClick: () => void removeExpense(e), danger: true },
                    ]}
                  />
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Cambios de precios */}
        <Card>
          <CardHeader title="Cambios de precios" icon={LineChart} description="Últimas variaciones registradas en tu lista de compras" />
          {changes.length === 0 ? (
            <p className="border-t border-line px-5 py-8 text-center text-sm text-fg-3">
              Sin cambios todavía. Registrá cotizaciones desde “Historial de precios” en cada pendiente.
            </p>
          ) : (
            <ul className="divide-y divide-line border-t border-line">
              {changes.map((c) => {
                const p = pendingById.get(c.entry.equipmentId);
                const up = c.diff > 0;
                return (
                  <li key={c.entry.id}>
                    <button
                      type="button"
                      onClick={() => setPricesFor(c.entry.equipmentId)}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface-2 sm:px-5"
                    >
                      <span className="w-20 shrink-0 text-xs text-fg-3">{formatDate(c.entry.date)}</span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm text-fg">{p?.name ?? 'Elemento'}</div>
                        <div className="tabular truncate text-xs text-fg-3">
                          {ars(c.previous)} → {ars(c.entry.price)}
                          {c.entry.note && ` · ${c.entry.note}`}
                        </div>
                      </div>
                      <span className={cn('tabular inline-flex items-center gap-1 text-xs font-medium', up ? 'text-danger' : 'text-accent')}>
                        {up ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                        {up ? '+' : ''}
                        {pct(c.pct, true)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      <ExpenseForm
        open={expenseOpen || editingExpense !== null}
        expense={editingExpense}
        onClose={() => {
          setExpenseOpen(false);
          setEditingExpense(null);
        }}
      />
      <PriceDialog equipmentId={pricesFor} onClose={() => setPricesFor(null)} />
    </div>
  );
}

function CompareBar({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  const w = Math.max(0, value) / max;
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between text-xs">
        <span className="text-fg-2">{label}</span>
        <span className={cn('tabular text-sm font-semibold', value < 0 ? 'text-danger' : 'text-fg')}>{ars(value)}</span>
      </div>
      <div className="h-3 w-full rounded-r-[4px]">
        <div className="h-full rounded-r-[4px] transition-[width] duration-700 ease-out" style={{ width: `${Math.max(w * 100, value > 0 ? 1 : 0)}%`, background: color }} />
      </div>
    </div>
  );
}

/** Fila editable del presupuesto de un proyecto. */
function BudgetRow({ project, showName }: { project: Project; showName: boolean }) {
  const { refresh } = useData();
  const toast = useToast();
  const [value, setValue] = useState(formatMoneyInput(project.budget));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => setValue(formatMoneyInput(project.budget)), [project.budget]);

  const parsed = value.trim() === '' ? 0 : parseMoney(value);
  const dirty = !Number.isNaN(parsed) && parsed !== project.budget;

  const save = async () => {
    if (Number.isNaN(parsed) || parsed < 0) {
      setError('Ingresá un importe válido');
      return;
    }
    setSaving(true);
    try {
      await api.update('projects', project.id, { budget: parsed });
      await refresh();
      setError(null);
      toast.success(`Presupuesto de “${project.name}” actualizado`);
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="flex flex-col gap-2 border-b border-line px-4 py-3 last:border-b-0 sm:flex-row sm:items-center sm:px-5"
    >
      {showName && (
        <span className="flex min-w-0 flex-1 items-center gap-2 text-sm">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: project.color }} />
          <span className="truncate">{project.name}</span>
        </span>
      )}
      <div className={cn('flex items-start gap-2', !showName && 'w-full sm:max-w-md')}>
        <div className="flex-1 sm:w-56">
          <MoneyInput
            value={value}
            onChange={(v) => {
              setValue(v);
              setError(null);
            }}
            invalid={!!error}
            aria-label={`Presupuesto de ${project.name}`}
            placeholder="Sin definir"
          />
          {error && <p className="mt-1 text-xs text-danger">{error}</p>}
        </div>
        <Button type="submit" variant={dirty ? 'primary' : 'secondary'} disabled={!dirty} loading={saving}>
          Guardar
        </Button>
      </div>
    </form>
  );
}
