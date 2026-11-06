import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, ExternalLink, History as HistoryIcon, Pencil, Plus, Trash2 } from 'lucide-react';
import { useData } from '../store/DataProvider.tsx';
import { Card, CardHeader } from '../components/ui/Card.tsx';
import { Button } from '../components/ui/Button.tsx';
import { CategoryChip, Tag } from '../components/ui/Badge.tsx';
import { EmptyState, FilterSelect, PageHeader, SearchInput, Toolbar, td, th } from '../components/ui/Layout.tsx';
import { ActionMenu } from '../components/ui/Menu.tsx';
import { useConfirm } from '../components/ui/Confirm.tsx';
import { useToast } from '../components/ui/Toast.tsx';
import { MonthlyBars } from '../components/charts/MonthlyBars.tsx';
import { ExpenseForm } from '../components/forms/SimpleForms.tsx';
import { api } from '../lib/api.ts';
import { ars, formatDate, matches, todayISO } from '../lib/format.ts';
import { cn } from '../lib/cn.ts';
import { exportHistory } from '../lib/exports.ts';
import { useHighlight, useOpenParam } from '../lib/hooks.ts';
import { handleSubmitError } from '../lib/validation.ts';
import { buildHistory, inScope, monthlySpending, sum, type HistoryEntry } from '../../shared/calc.ts';
import type { Expense } from '../../shared/schemas.ts';

type Kind = 'all' | 'equipo' | 'gasto';
type Period = 'all' | 'month' | '3m' | 'year' | 'last-year';
type Sort = 'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc';

function periodStart(period: Period): [string, string] {
  const today = todayISO();
  const [y, m] = today.split('-').map(Number);
  const pad = (n: number) => String(n).padStart(2, '0');
  switch (period) {
    case 'month':
      return [`${y}-${pad(m)}-01`, '9999'];
    case '3m': {
      const d = new Date(y, m - 3, 1);
      return [`${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`, '9999'];
    }
    case 'year':
      return [`${y}-01-01`, '9999'];
    case 'last-year':
      return [`${y - 1}-01-01`, `${y - 1}-12-31`];
    default:
      return ['0000', '9999'];
  }
}

export function History() {
  const { data, scope, categoryById, supplierById, projectById, refresh, loading } = useData();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<Kind>('all');
  const [category, setCategory] = useState('all');
  const [period, setPeriod] = useState<Period>('all');
  const [sort, setSort] = useState<Sort>('date-desc');
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [highlight, setHighlight] = useHighlight();

  const history = useMemo(() => buildHistory(inScope(data.equipment, scope), inScope(data.expenses, scope), data.upgrades), [data, scope]);
  const monthly = useMemo(() => monthlySpending(history, 12), [history]);

  useOpenParam((id) => {
    setHighlight(id);
    if (id.startsWith('expense:')) {
      const e = data.expenses.find((x) => `expense:${x.id}` === id);
      if (e) setEditingExpense(e);
    }
  }, !loading);

  const rows = useMemo(() => {
    const [from, to] = periodStart(period);
    const filtered = history.filter(
      (h) =>
        (kind === 'all' || h.kind === kind) &&
        (category === 'all' || h.categoryId === category) &&
        h.date >= from &&
        h.date <= to &&
        matches(query, h.description, h.detail, h.categoryId ? categoryById.get(h.categoryId)?.name : '', h.supplierId ? supplierById.get(h.supplierId)?.name : ''),
    );
    const sorted = [...filtered];
    if (sort === 'date-asc') sorted.sort((a, b) => a.date.localeCompare(b.date));
    else if (sort === 'amount-desc') sorted.sort((a, b) => b.amount - a.amount);
    else if (sort === 'amount-asc') sorted.sort((a, b) => a.amount - b.amount);
    return sorted;
  }, [history, kind, category, period, query, sort, categoryById, supplierById]);

  const total = sum(rows.map((r) => r.amount));

  const removeExpense = async (h: HistoryEntry) => {
    if (!(await confirm({ title: 'Eliminar gasto', message: `¿Eliminar “${h.description}” (${ars(h.amount)})?`, confirmLabel: 'Eliminar', danger: true }))) return;
    try {
      await api.remove('expenses', h.refId);
      await refresh();
      toast.success('Gasto eliminado');
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    }
  };

  const menu = (h: HistoryEntry) =>
    h.kind === 'equipo' ? (
      <ActionMenu items={[{ label: 'Ver en Equipamiento', icon: ExternalLink, onClick: () => navigate(`/equipamiento?open=${h.refId}`) }]} />
    ) : (
      <ActionMenu
        items={[
          { label: 'Editar gasto', icon: Pencil, onClick: () => setEditingExpense(data.expenses.find((e) => e.id === h.refId) ?? null) },
          { label: 'Eliminar', icon: Trash2, onClick: () => void removeExpense(h), danger: true },
        ]}
      />
    );

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Historial de compras"
        description={`Total invertido: ${ars(sum(history.map((h) => h.amount)))} en ${history.length} registros`}
        actions={
          <>
            <Button icon={Download} onClick={() => exportHistory(rows, data)} disabled={rows.length === 0}>
              Exportar CSV
            </Button>
            <Button variant="primary" icon={Plus} onClick={() => setExpenseOpen(true)}>
              Registrar gasto
            </Button>
          </>
        }
      />

      {history.length > 0 && (
        <Card className="mb-4">
          <CardHeader title="Gasto mensual" description="Últimos 12 meses · equipos y gastos" />
          <div className="px-2 pb-4 sm:px-3">
            <MonthlyBars data={monthly} height={180} />
          </div>
        </Card>
      )}

      <Toolbar>
        <SearchInput value={query} onChange={setQuery} placeholder="Buscar compras…" className="col-span-2 sm:w-64" />
        <FilterSelect
          label="Tipo"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'all', label: 'Equipos y gastos' },
            { value: 'equipo', label: 'Sólo equipos' },
            { value: 'gasto', label: 'Sólo gastos' },
          ]}
          className="sm:w-44"
        />
        <FilterSelect
          label="Período"
          value={period}
          onChange={setPeriod}
          options={[
            { value: 'all', label: 'Todo el historial' },
            { value: 'month', label: 'Este mes' },
            { value: '3m', label: 'Últimos 3 meses' },
            { value: 'year', label: 'Este año' },
            { value: 'last-year', label: 'Año pasado' },
          ]}
          className="sm:w-44"
        />
        <FilterSelect
          label="Categoría"
          value={category}
          onChange={setCategory}
          options={[{ value: 'all', label: 'Todas las categorías' }, ...data.categories.map((c) => ({ value: c.id, label: c.name }))]}
          className="sm:w-52"
        />
        <FilterSelect
          label="Ordenar"
          value={sort}
          onChange={setSort}
          options={[
            { value: 'date-desc', label: 'Orden: más recientes' },
            { value: 'date-asc', label: 'Orden: más antiguas' },
            { value: 'amount-desc', label: 'Orden: importe mayor a menor' },
            { value: 'amount-asc', label: 'Orden: importe menor a mayor' },
          ]}
          className="sm:w-48"
        />
      </Toolbar>

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState
            icon={HistoryIcon}
            title={history.length === 0 ? 'Todavía no hay compras' : 'Sin resultados'}
            description={
              history.length === 0
                ? 'Las compras aparecen acá cuando agregás equipos a tu inventario, marcás pendientes como comprados o registrás gastos.'
                : 'Probá con otros filtros.'
            }
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead className="border-b border-line bg-surface-2/50">
                  <tr>
                    <th className={th}>Fecha</th>
                    <th className={th}>Descripción</th>
                    <th className={th}>Tipo</th>
                    <th className={th}>Categoría</th>
                    <th className={cn(th, 'hidden lg:table-cell')}>Proveedor</th>
                    <th className={cn(th, 'text-right')}>Cant.</th>
                    <th className={cn(th, 'text-right')}>Total</th>
                    <th className={th}>
                      <span className="sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((h) => (
                    <tr key={h.id} data-row-id={h.id} className={cn('transition-colors hover:bg-surface-2/60', highlight === h.id && 'animate-highlight')}>
                      <td className={cn(td, 'whitespace-nowrap text-fg-2')}>{formatDate(h.date)}</td>
                      <td className={td}>
                        <div className="max-w-[280px] truncate font-medium text-fg">{h.description}</div>
                        <div className="max-w-[280px] truncate text-xs text-fg-3">
                          {[h.detail, scope === 'all' && data.projects.length > 1 ? projectById.get(h.projectId)?.name : null].filter(Boolean).join(' · ') || '—'}
                        </div>
                      </td>
                      <td className={td}>
                        <div className="flex gap-1 whitespace-nowrap">
                          <Tag>{h.kind === 'equipo' ? 'Equipo' : 'Gasto'}</Tag>
                          {h.isUpgrade && <Tag className="border-transparent bg-[color-mix(in_srgb,var(--chart-4)_14%,transparent)]">Upgrade</Tag>}
                          {h.replaced && <Tag title="Reemplazado por un upgrade">Reemplazado</Tag>}
                        </div>
                      </td>
                      <td className={td}>{h.categoryId ? <CategoryChip category={categoryById.get(h.categoryId)} className="max-w-[170px]" /> : <span className="text-fg-3">—</span>}</td>
                      <td className={cn(td, 'hidden max-w-[150px] truncate text-fg-2 lg:table-cell')}>{h.supplierId ? supplierById.get(h.supplierId)?.name : '—'}</td>
                      <td className={cn(td, 'tabular text-right whitespace-nowrap text-fg-2')}>
                        {h.quantity > 1 ? `${h.quantity} × ${ars(h.unitPrice)}` : h.quantity}
                      </td>
                      <td className={cn(td, 'tabular text-right font-medium')}>{ars(h.amount)}</td>
                      <td className={cn(td, 'w-10')}>{menu(h)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line md:hidden">
              {rows.map((h) => (
                <li key={h.id} data-row-id={h.id} className={cn('flex items-center gap-3 px-4 py-3', highlight === h.id && 'animate-highlight')}>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-fg">{h.description}</div>
                    <div className="truncate text-xs text-fg-3">
                      {formatDate(h.date)} · {h.kind === 'equipo' ? 'Equipo' : 'Gasto'}
                      {h.quantity > 1 && ` · ${h.quantity} u.`}
                    </div>
                  </div>
                  <span className="tabular text-sm font-medium">{ars(h.amount)}</span>
                  {menu(h)}
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between border-t border-line bg-surface-2/40 px-4 py-2.5 text-xs text-fg-3">
              <span>{rows.length} registros</span>
              <span>
                Total filtrado: <span className="tabular font-semibold text-fg">{ars(total)}</span>
              </span>
            </div>
          </>
        )}
      </Card>

      <ExpenseForm
        open={expenseOpen || editingExpense !== null}
        expense={editingExpense}
        onClose={() => {
          setExpenseOpen(false);
          setEditingExpense(null);
        }}
      />
    </div>
  );
}
