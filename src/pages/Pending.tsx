import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Ban,
  Check,
  Download,
  ExternalLink,
  LineChart,
  Pencil,
  Plus,
  RotateCcw,
  ShoppingCart,
  Trash2,
  Undo2,
} from 'lucide-react';
import { useData } from '../store/DataProvider.tsx';
import { Card } from '../components/ui/Card.tsx';
import { Button } from '../components/ui/Button.tsx';
import { CategoryChip, PRIORITY_COLORS, PriorityBadge, StatusBadge, Tag } from '../components/ui/Badge.tsx';
import { EmptyState, FilterSelect, PageHeader, SearchInput, Tabs, Toolbar, td, th } from '../components/ui/Layout.tsx';
import { ActionMenu } from '../components/ui/Menu.tsx';
import { useConfirm } from '../components/ui/Confirm.tsx';
import { useToast } from '../components/ui/Toast.tsx';
import { PendingForm } from '../components/forms/PendingForm.tsx';
import { PurchaseDialog } from '../components/forms/PurchaseDialog.tsx';
import { PriceDialog } from '../components/forms/PriceDialog.tsx';
import { api } from '../lib/api.ts';
import { ars, formatDate, matches, num, pct } from '../lib/format.ts';
import { cn } from '../lib/cn.ts';
import { exportPending } from '../lib/exports.ts';
import { useHighlight, useOpenParam } from '../lib/hooks.ts';
import { handleSubmitError } from '../lib/validation.ts';
import { comparePriority, inScope, pendingByPriority, pendingTotal, priceTrend, sum } from '../../shared/calc.ts';
import { PRIORITIES, PRIORITY_LABELS, type PendingItem, type PendingStatus, type Priority } from '../../shared/schemas.ts';

type Sort = 'priority' | 'price-desc' | 'price-asc' | 'name' | 'recent';
type TabValue = PendingStatus | 'all';

const SORTS: { value: Sort; label: string }[] = [
  { value: 'priority', label: 'Orden: prioridad' },
  { value: 'price-desc', label: 'Orden: precio mayor a menor' },
  { value: 'price-asc', label: 'Orden: precio menor a mayor' },
  { value: 'name', label: 'Orden: nombre (A-Z)' },
  { value: 'recent', label: 'Orden: agregados recientemente' },
];

export function Pending() {
  const { data, scope, categoryById, supplierById, projectById, refresh, loading } = useData();
  const toast = useToast();
  const confirm = useConfirm();
  const [params, setParams] = useSearchParams();

  const [tab, setTab] = useState<TabValue>('pendiente');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [priority, setPriority] = useState<'all' | Priority>('all');
  const [sort, setSort] = useState<Sort>('priority');
  const [editing, setEditing] = useState<PendingItem | null>(null);
  const [creating, setCreating] = useState(false);
  const [buying, setBuying] = useState<PendingItem | null>(null);
  const [pricesFor, setPricesFor] = useState<string | null>(null);
  const [highlight, setHighlight] = useHighlight();

  useEffect(() => {
    if (params.get('new')) {
      setCreating(true);
      const next = new URLSearchParams(params);
      next.delete('new');
      setParams(next, { replace: true });
    }
  }, [params, setParams]);

  useOpenParam((id) => {
    const p = data.pending.find((x) => x.id === id);
    if (p) {
      setTab(p.status);
      setHighlight(id);
      setEditing(p);
    }
  }, !loading);

  const scoped = useMemo(() => inScope(data.pending, scope), [data.pending, scope]);
  const counts = useMemo(
    () => ({
      pendiente: scoped.filter((p) => p.status === 'pendiente').length,
      comprado: scoped.filter((p) => p.status === 'comprado').length,
      descartado: scoped.filter((p) => p.status === 'descartado').length,
      all: scoped.length,
    }),
    [scoped],
  );
  const byPriority = useMemo(() => pendingByPriority(scoped), [scoped]);

  const rows = useMemo(() => {
    const filtered = scoped.filter(
      (p) =>
        (tab === 'all' || p.status === tab) &&
        (category === 'all' || p.categoryId === category) &&
        (priority === 'all' || p.priority === priority) &&
        matches(query, p.name, p.description, p.notes, categoryById.get(p.categoryId)?.name, p.supplierId ? supplierById.get(p.supplierId)?.name : ''),
    );
    const sorted = [...filtered];
    switch (sort) {
      case 'price-desc':
        sorted.sort((a, b) => pendingTotal(b) - pendingTotal(a));
        break;
      case 'price-asc':
        sorted.sort((a, b) => pendingTotal(a) - pendingTotal(b));
        break;
      case 'name':
        sorted.sort((a, b) => a.name.localeCompare(b.name, 'es'));
        break;
      case 'recent':
        sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        break;
      default:
        sorted.sort((a, b) => comparePriority(a.priority, b.priority) || pendingTotal(b) - pendingTotal(a));
    }
    return sorted;
  }, [scoped, tab, category, priority, query, sort, categoryById, supplierById]);

  const openRows = rows.filter((r) => r.status === 'pendiente');
  const totalOpen = sum(openRows.map(pendingTotal));
  const totalOpenAll = sum(scoped.filter((p) => p.status === 'pendiente').map(pendingTotal));

  /* ---------------------------- acciones ---------------------------- */

  const run = async (fn: () => Promise<unknown>, message: string) => {
    try {
      await fn();
      await refresh();
      toast.success(message);
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    }
  };

  const discard = (p: PendingItem) => run(() => api.update('pending', p.id, { status: 'descartado' }), 'Marcado como descartado');
  const restore = (p: PendingItem) => run(() => api.update('pending', p.id, { status: 'pendiente' }), 'Vuelve a estar pendiente');

  const revert = async (p: PendingItem) => {
    const ok = await confirm({
      title: 'Revertir compra',
      message: (
        <>
          <strong className="text-fg">{p.name}</strong> volverá a la lista de pendientes y se eliminará el equipo que se creó en Mi
          equipamiento con esta compra.
        </>
      ),
      confirmLabel: 'Revertir compra',
      danger: true,
    });
    if (ok) await run(() => api.revert(p.id, true), 'Compra revertida');
  };

  const remove = async (p: PendingItem) => {
    const ok = await confirm({
      title: 'Eliminar de la lista',
      message: (
        <>
          ¿Eliminar <strong className="text-fg">{p.name}</strong> y su historial de precios?
          {p.status === 'comprado' && ' El equipo en Mi equipamiento se conserva.'}
        </>
      ),
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (ok) await run(() => api.remove('pending', p.id), 'Elemento eliminado');
  };

  const menu = (p: PendingItem) => (
    <ActionMenu
      items={[
        { label: 'Marcar como comprado', icon: Check, onClick: () => setBuying(p), hidden: p.status !== 'pendiente' },
        { label: 'Editar', icon: Pencil, onClick: () => setEditing(p) },
        { label: 'Historial de precios', icon: LineChart, onClick: () => setPricesFor(p.id) },
        { label: 'Abrir enlace de compra', icon: ExternalLink, onClick: () => window.open(p.url, '_blank', 'noopener'), hidden: !p.url },
        { label: 'Descartar', icon: Ban, onClick: () => void discard(p), hidden: p.status !== 'pendiente' },
        { label: 'Restaurar a pendiente', icon: RotateCcw, onClick: () => void restore(p), hidden: p.status !== 'descartado' },
        { label: 'Revertir compra', icon: Undo2, onClick: () => void revert(p), hidden: p.status !== 'comprado' },
        { label: 'Eliminar', icon: Trash2, onClick: () => void remove(p), danger: true, separatorBefore: true },
      ]}
    />
  );

  const buyButton = (p: PendingItem) =>
    p.status === 'pendiente' ? (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setBuying(p);
        }}
        title="Marcar como comprado"
        aria-label={`Marcar ${p.name} como comprado`}
        className="group/buy flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px] border-line-strong transition-colors hover:border-accent hover:bg-accent-soft"
      >
        <Check size={11} className="text-accent opacity-0 transition-opacity group-hover/buy:opacity-100" />
      </button>
    ) : p.status === 'comprado' ? (
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink">
        <Check size={12} strokeWidth={3} />
      </span>
    ) : (
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px] border-dashed border-line-strong" />
    );

  const priceCell = (p: PendingItem) => {
    if (p.status === 'comprado' && p.actualUnitPrice !== null) {
      const diff = p.actualUnitPrice - p.estimatedUnitPrice;
      return (
        <div>
          <div className="tabular">{ars(p.actualUnitPrice)}</div>
          {diff !== 0 && p.estimatedUnitPrice > 0 && (
            <div className={cn('tabular text-[11px]', diff > 0 ? 'text-danger' : 'text-accent')}>
              {diff > 0 ? '+' : ''}
              {pct(diff / p.estimatedUnitPrice)} vs. est.
            </div>
          )}
        </div>
      );
    }
    const trend = priceTrend(p.id, data.priceHistory);
    return (
      <div>
        <div className="tabular text-fg-2">{ars(p.estimatedUnitPrice)}</div>
        {trend.previous !== null && trend.diff !== 0 && (
          <div className={cn('tabular text-[11px]', trend.diff > 0 ? 'text-danger' : 'text-accent')}>
            {trend.diff > 0 ? '↑' : '↓'} {pct(Math.abs(trend.pct))}
          </div>
        )}
      </div>
    );
  };

  const totalFor = (p: PendingItem) => (p.status === 'comprado' && p.actualUnitPrice !== null ? p.actualUnitPrice * p.quantity : pendingTotal(p));

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Pendientes de compra"
        description={`${num(counts.pendiente)} pendientes · total estimado ${ars(totalOpenAll)}`}
        actions={
          <>
            <Button icon={Download} onClick={() => exportPending(rows, data)} disabled={rows.length === 0}>
              Exportar CSV
            </Button>
            <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
              Agregar pendiente
            </Button>
          </>
        }
      />

      {/* Resumen por prioridad (clic para filtrar) */}
      <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {byPriority.map((b) => (
          <button
            key={b.priority}
            type="button"
            onClick={() => {
              setTab('pendiente');
              setPriority(priority === b.priority ? 'all' : b.priority);
            }}
            aria-pressed={priority === b.priority}
            className={cn(
              'rounded-xl border bg-surface p-3 text-left transition-colors hover:border-line-strong',
              priority === b.priority ? 'border-accent ring-3 ring-accent-soft' : 'border-line',
            )}
          >
            <div className="flex items-center gap-1.5 text-xs text-fg-2">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: PRIORITY_COLORS[b.priority] }} />
              {PRIORITY_LABELS[b.priority]}
              <span className="ml-auto text-fg-3">{b.count}</span>
            </div>
            <div className="tabular mt-1.5 text-base font-semibold text-fg">{ars(b.amount)}</div>
          </button>
        ))}
      </div>

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'pendiente', label: 'Pendientes', count: counts.pendiente },
          { value: 'comprado', label: 'Comprados', count: counts.comprado },
          { value: 'descartado', label: 'Descartados', count: counts.descartado },
          { value: 'all', label: 'Todos', count: counts.all },
        ]}
      />

      <Toolbar>
        <SearchInput value={query} onChange={setQuery} placeholder="Buscar producto, tienda, notas…" className="col-span-2 sm:w-72" />
        <FilterSelect
          label="Categoría"
          value={category}
          onChange={setCategory}
          options={[{ value: 'all', label: 'Todas las categorías' }, ...data.categories.map((c) => ({ value: c.id, label: c.name }))]}
          className="sm:w-52"
        />
        <FilterSelect
          label="Prioridad"
          value={priority}
          onChange={setPriority}
          options={[{ value: 'all', label: 'Todas las prioridades' }, ...PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p] }))]}
          className="sm:w-44"
        />
        <FilterSelect label="Ordenar" value={sort} onChange={setSort} options={SORTS} className="col-span-2 sm:col-span-1 sm:w-56" />
      </Toolbar>

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState
            icon={ShoppingCart}
            title={scoped.length === 0 ? 'Tu lista de compras está vacía' : 'No hay elementos en esta vista'}
            description={
              scoped.length === 0
                ? 'Agregá lo que te falta comprar con su precio estimado y prioridad. Cuando lo compres, se pasa solo a tu inventario.'
                : 'Probá con otra pestaña o filtro.'
            }
            action={
              scoped.length === 0 ? (
                <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
                  Agregar pendiente
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead className="border-b border-line bg-surface-2/50">
                  <tr>
                    <th className={cn(th, 'w-10')}>
                      <span className="sr-only">Comprar</span>
                    </th>
                    <th className={th}>Producto</th>
                    <th className={th}>Categoría</th>
                    <th className={cn(th, 'text-right')}>Cant.</th>
                    <th className={cn(th, 'text-right')}>{tab === 'comprado' ? 'Precio unit.' : 'Unit. estimado'}</th>
                    <th className={cn(th, 'text-right')}>Total</th>
                    <th className={th}>Prioridad</th>
                    <th className={cn(th, 'hidden lg:table-cell')}>Tienda</th>
                    {tab !== 'pendiente' && <th className={th}>Estado</th>}
                    <th className={th}>
                      <span className="sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((p) => {
                    const supplier = p.supplierId ? supplierById.get(p.supplierId) : undefined;
                    return (
                      <tr
                        key={p.id}
                        data-row-id={p.id}
                        onClick={() => setEditing(p)}
                        className={cn(
                          'cursor-pointer transition-colors hover:bg-surface-2/60',
                          p.status === 'descartado' && 'opacity-60',
                          highlight === p.id && 'animate-highlight',
                        )}
                      >
                        <td className={td} onClick={(e) => e.stopPropagation()}>
                          {buyButton(p)}
                        </td>
                        <td className={td}>
                          <div className={cn('max-w-[280px] truncate font-medium text-fg', p.status === 'descartado' && 'line-through')}>{p.name}</div>
                          <div className="max-w-[280px] truncate text-xs text-fg-3">
                            {[
                              p.status === 'comprado' && p.purchasedAt ? `Comprado el ${formatDate(p.purchasedAt)}` : p.description,
                              scope === 'all' ? projectById.get(p.projectId)?.name : null,
                            ]
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </div>
                        </td>
                        <td className={td}>
                          <CategoryChip category={categoryById.get(p.categoryId)} className="max-w-[170px]" />
                        </td>
                        <td className={cn(td, 'tabular text-right')}>{p.quantity}</td>
                        <td className={cn(td, 'text-right')}>{priceCell(p)}</td>
                        <td className={cn(td, 'tabular text-right font-medium')}>{ars(totalFor(p))}</td>
                        <td className={td}>
                          <PriorityBadge priority={p.priority} />
                        </td>
                        <td className={cn(td, 'hidden max-w-[150px] lg:table-cell')} onClick={(e) => p.url && e.stopPropagation()}>
                          {p.url ? (
                            <a href={p.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 text-fg-2 hover:text-accent">
                              <span className="truncate">{supplier?.name ?? 'Ver tienda'}</span>
                              <ExternalLink size={12} className="shrink-0" />
                            </a>
                          ) : (
                            <span className="block truncate text-fg-2">{supplier?.name ?? '—'}</span>
                          )}
                        </td>
                        {tab !== 'pendiente' && (
                          <td className={td}>
                            <StatusBadge status={p.status} />
                          </td>
                        )}
                        <td className={cn(td, 'w-10')} onClick={(e) => e.stopPropagation()}>
                          {menu(p)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-line md:hidden">
              {rows.map((p) => (
                <li
                  key={p.id}
                  data-row-id={p.id}
                  onClick={() => setEditing(p)}
                  className={cn('flex cursor-pointer gap-3 px-4 py-3 active:bg-surface-2', p.status === 'descartado' && 'opacity-60', highlight === p.id && 'animate-highlight')}
                >
                  <div className="pt-0.5" onClick={(e) => e.stopPropagation()}>
                    {buyButton(p)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className={cn('truncate text-sm font-medium text-fg', p.status === 'descartado' && 'line-through')}>{p.name}</div>
                        <div className="truncate text-xs text-fg-3">
                          {p.quantity} × {ars(p.status === 'comprado' && p.actualUnitPrice !== null ? p.actualUnitPrice : p.estimatedUnitPrice)}
                          {p.supplierId && ` · ${supplierById.get(p.supplierId)?.name ?? ''}`}
                        </div>
                      </div>
                      <div onClick={(e) => e.stopPropagation()}>{menu(p)}</div>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <PriorityBadge priority={p.priority} />
                      <CategoryChip category={categoryById.get(p.categoryId)} />
                      {p.status !== 'pendiente' && <StatusBadge status={p.status} />}
                      {p.url && (
                        <a href={p.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
                          <Tag>
                            <ExternalLink size={11} /> Tienda
                          </Tag>
                        </a>
                      )}
                      <span className="tabular ml-auto text-sm font-medium">{ars(totalFor(p))}</span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-2/40 px-4 py-2.5 text-xs text-fg-3">
              <span>{rows.length} elementos en esta vista</span>
              {openRows.length > 0 && (
                <span>
                  Pendiente en esta vista: <span className="tabular font-semibold text-fg">{ars(totalOpen)}</span>
                </span>
              )}
            </div>
          </>
        )}
      </Card>

      <PendingForm
        open={creating || editing !== null}
        pending={editing}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        onSaved={(id) => setHighlight(id)}
        onBuy={(p) => {
          setEditing(null);
          setBuying(p);
        }}
        onPrices={(p) => {
          setEditing(null);
          setPricesFor(p.id);
        }}
      />
      <PurchaseDialog pending={buying} onClose={() => setBuying(null)} />
      <PriceDialog pendingId={pricesFor} onClose={() => setPricesFor(null)} />
    </div>
  );
}
