import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, LayoutList, ListTree, Package, Plus, Rocket } from 'lucide-react';
import { useData } from '../store/DataProvider.tsx';
import { Card, ProgressBar } from '../components/ui/Card.tsx';
import { Button } from '../components/ui/Button.tsx';
import { CategoryIcon } from '../components/ui/Badge.tsx';
import { EmptyState, FilterSelect, PageHeader, SearchInput, Tabs, Toolbar } from '../components/ui/Layout.tsx';
import { EquipmentForm } from '../components/forms/EquipmentForm.tsx';
import { PriceDialog } from '../components/forms/PriceDialog.tsx';
import { CompleteUpgradeDialog, UpgradeForm } from '../components/forms/UpgradeForms.tsx';
import { EquipmentRow, QuickAdd, type RowHandlers } from '../components/equipment/EquipmentRow.tsx';
import { UpgradesPanel } from '../components/equipment/UpgradesPanel.tsx';
import { useEquipmentActions } from '../components/equipment/useEquipmentActions.tsx';
import { ars, matches, num, pct } from '../lib/format.ts';
import { cn } from '../lib/cn.ts';
import { exportEquipment } from '../lib/exports.ts';
import { useHighlight, useLocalState, useOpenParam } from '../lib/hooks.ts';
import { active, comparePriority, computeStats, inScope, lineTotal, sum, upgradesInScope } from '../../shared/calc.ts';
import { PRIORITIES, PRIORITY_LABELS, type Equipment as EquipmentT, type Priority, type Upgrade } from '../../shared/schemas.ts';

type TabValue = 'falta' | 'tengo' | 'upgrades' | 'todo';
type Sort = 'priority' | 'price-desc' | 'price-asc' | 'name' | 'recent';

const SORTS: { value: Sort; label: string }[] = [
  { value: 'priority', label: 'Orden: prioridad' },
  { value: 'price-desc', label: 'Orden: precio mayor a menor' },
  { value: 'price-asc', label: 'Orden: precio menor a mayor' },
  { value: 'name', label: 'Orden: nombre (A-Z)' },
  { value: 'recent', label: 'Orden: agregados recientemente' },
];

export function Equipment() {
  const { data, scope, categoryById, supplierById, loading } = useData();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useLocalState<TabValue>('im-eq-tab', 'falta');
  const [grouped, setGrouped] = useLocalState<'si' | 'no'>('im-eq-grouped', 'si');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [priority, setPriority] = useState<'all' | Priority>('all');
  const [sort, setSort] = useState<Sort>('priority');
  const [editing, setEditing] = useState<EquipmentT | null>(null);
  const [creating, setCreating] = useState(false);
  const [pricesFor, setPricesFor] = useState<string | null>(null);
  const [upgradeFor, setUpgradeFor] = useState<string | null | undefined>(undefined);
  const [editingUpgrade, setEditingUpgrade] = useState<Upgrade | null>(null);
  const [completing, setCompleting] = useState<Upgrade | null>(null);
  const [highlight, setHighlight] = useHighlight();
  const actions = useEquipmentActions(setHighlight);

  // Parámetros de URL: ?new=1, ?tab=, ?categoria=
  useEffect(() => {
    const next = new URLSearchParams(params);
    let changed = false;
    const t = params.get('tab') as TabValue | null;
    if (t && ['falta', 'tengo', 'upgrades', 'todo'].includes(t)) {
      setTab(t);
      next.delete('tab');
      changed = true;
    }
    const c = params.get('categoria');
    if (c) {
      setCategory(c);
      setTab('todo');
      next.delete('categoria');
      changed = true;
    }
    if (params.get('new')) {
      if (params.get('new') === 'upgrade') setUpgradeFor(null);
      else setCreating(true);
      next.delete('new');
      changed = true;
    }
    if (changed) setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  useOpenParam((id) => {
    const e = data.equipment.find((x) => x.id === id);
    if (e) {
      setTab(e.owned ? 'tengo' : 'falta');
      setHighlight(id);
      setEditing(e);
      return;
    }
    const u = data.upgrades.find((x) => x.id === id);
    if (u) {
      setTab('upgrades');
      setHighlight(id);
      setEditingUpgrade(u);
    }
  }, !loading);

  const scoped = useMemo(() => active(inScope(data.equipment, scope)), [data.equipment, scope]);
  const stats = useMemo(() => computeStats(data, scope), [data, scope]);
  const upgradesByItem = useMemo(() => {
    const m = new Map<string, Upgrade[]>();
    for (const u of data.upgrades) m.set(u.equipmentId, [...(m.get(u.equipmentId) ?? []), u]);
    return m;
  }, [data.upgrades]);
  const openUpgrades = useMemo(() => upgradesInScope(data, scope).filter((u) => !u.done), [data, scope]);

  const rows = useMemo(() => {
    const filtered = scoped.filter(
      (e) =>
        (tab === 'todo' || (tab === 'tengo' ? e.owned : !e.owned)) &&
        (category === 'all' || e.categoryId === category) &&
        (priority === 'all' || (!e.owned && e.priority === priority)) &&
        matches(query, e.name, e.detail, e.notes, categoryById.get(e.categoryId)?.name, e.supplierId ? supplierById.get(e.supplierId)?.name : ''),
    );
    const sorted = [...filtered];
    const byOwned = (a: EquipmentT, b: EquipmentT) => Number(a.owned) - Number(b.owned);
    switch (sort) {
      case 'price-desc':
        sorted.sort((a, b) => lineTotal(b) - lineTotal(a));
        break;
      case 'price-asc':
        sorted.sort((a, b) => lineTotal(a) - lineTotal(b));
        break;
      case 'name':
        sorted.sort((a, b) => a.name.localeCompare(b.name, 'es'));
        break;
      case 'recent':
        sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        break;
      default:
        sorted.sort((a, b) => byOwned(a, b) || comparePriority(a.priority, b.priority) || lineTotal(b) - lineTotal(a));
    }
    return sorted;
  }, [scoped, tab, category, priority, query, sort, categoryById, supplierById]);

  const groups = useMemo(() => {
    if (grouped !== 'si') return null;
    return data.categories
      .map((c) => ({
        category: c,
        rows: rows.filter((r) => r.categoryId === c.id),
        all: scoped.filter((r) => r.categoryId === c.id),
      }))
      .filter((g) => g.rows.length > 0);
  }, [grouped, rows, data.categories, scoped]);

  const handlers: RowHandlers = {
    onToggle: (e) => void actions.toggleOwned(e),
    onEdit: setEditing,
    onDuplicate: (e) => void actions.duplicate(e),
    onDelete: (e) => void actions.remove(e),
    onPrices: (e) => setPricesFor(e.id),
    onUpgrade: (e) => setUpgradeFor(e.id),
    onPaid: (e) => actions.openPaid(e),
  };

  const filtersActive = query !== '' || category !== 'all' || priority !== 'all';
  const viewTotal = sum(rows.map(lineTotal));

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Equipamiento"
        description={`${stats.ownedCount} de ${stats.totalRegistered} conseguidos · falta invertir ${ars(stats.pendingCost)}`}
        actions={
          <>
            <Button icon={Download} onClick={() => exportEquipment(rows, data)} disabled={rows.length === 0 || tab === 'upgrades'}>
              <span className="hidden sm:inline">Exportar CSV</span>
              <span className="sm:hidden">CSV</span>
            </Button>
            {tab === 'upgrades' ? (
              <Button variant="primary" icon={Rocket} onClick={() => setUpgradeFor(null)}>
                Nueva meta
              </Button>
            ) : (
              <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
                Agregar
              </Button>
            )}
          </>
        }
      />

      {/* Progreso general */}
      <Card className="mb-5 p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-xs text-fg-3">Conseguido</div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="text-2xl font-semibold tracking-tight">{pct(stats.completionByCount)}</span>
              <span className="text-sm text-fg-3">
                {stats.ownedCount} de {stats.totalRegistered}
              </span>
            </div>
          </div>
          <div className="flex gap-6 text-right">
            <div>
              <div className="text-xs text-fg-3">Me falta</div>
              <div className="tabular text-sm font-semibold">{ars(stats.pendingCost)}</div>
            </div>
            <div>
              <div className="text-xs text-fg-3">Upgrades</div>
              <div className="tabular text-sm font-semibold">{ars(stats.upgradesCost)}</div>
            </div>
          </div>
        </div>
        <ProgressBar value={stats.completionByCount} className="mt-3" height={8} glow />
      </Card>

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'falta', label: 'Me falta', count: stats.missingCount },
          { value: 'tengo', label: 'Lo tengo', count: stats.ownedCount },
          { value: 'upgrades', label: 'Upgrades', count: openUpgrades.length },
          { value: 'todo', label: 'Todo', count: stats.totalRegistered },
        ]}
      />

      {tab !== 'upgrades' && <QuickAdd key={tab} owned={tab === 'tengo'} defaultCategoryId={category !== 'all' ? category : undefined} onCreated={setHighlight} />}

      <Toolbar>
        <SearchInput value={query} onChange={setQuery} placeholder="Buscar…" className="col-span-2 sm:w-64" />
        {tab !== 'upgrades' && (
          <>
            <FilterSelect
              label="Categoría"
              value={category}
              onChange={setCategory}
              options={[{ value: 'all', label: 'Todas las categorías' }, ...data.categories.map((c) => ({ value: c.id, label: c.name }))]}
              className="sm:w-52"
            />
            {tab !== 'tengo' && (
              <FilterSelect
                label="Prioridad"
                value={priority}
                onChange={setPriority}
                options={[{ value: 'all', label: 'Todas las prioridades' }, ...PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p] }))]}
                className="sm:w-44"
              />
            )}
            <FilterSelect label="Ordenar" value={sort} onChange={setSort} options={SORTS} className={cn('sm:w-56', tab === 'tengo' && 'col-span-1')} />
            <Button
              variant="subtle"
              icon={grouped === 'si' ? ListTree : LayoutList}
              onClick={() => setGrouped(grouped === 'si' ? 'no' : 'si')}
              aria-pressed={grouped === 'si'}
              className="col-span-2 sm:col-span-1"
            >
              {grouped === 'si' ? 'Agrupado' : 'Lista'}
            </Button>
            {filtersActive && (
              <Button
                variant="ghost"
                size="sm"
                className="col-span-2 sm:col-span-1"
                onClick={() => {
                  setQuery('');
                  setCategory('all');
                  setPriority('all');
                }}
              >
                Limpiar filtros
              </Button>
            )}
          </>
        )}
      </Toolbar>

      {tab === 'upgrades' ? (
        <UpgradesPanel
          query={query}
          highlight={highlight}
          onNew={() => setUpgradeFor(null)}
          onEdit={setEditingUpgrade}
          onComplete={setCompleting}
        />
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={Package}
            title={
              scoped.length === 0
                ? 'Empezá tu lista de equipamiento'
                : filtersActive
                  ? 'No hay resultados'
                  : tab === 'falta'
                    ? '¡No te falta nada!'
                    : 'Todavía no marcaste nada como conseguido'
            }
            description={
              scoped.length === 0
                ? 'Anotá arriba lo que tenés y lo que te falta. A medida que lo consigas, marcalo con el círculo.'
                : filtersActive
                  ? 'Probá con otros filtros o términos de búsqueda.'
                  : tab === 'falta'
                    ? 'Todo lo que anotaste ya lo tenés. Podés planear upgrades en la pestaña Upgrades.'
                    : 'Tocá el círculo de un equipo en “Me falta” cuando lo consigas.'
            }
          />
        </Card>
      ) : groups ? (
        <div className="space-y-4">
          {groups.map((g) => {
            const owned = g.all.filter((e) => e.owned).length;
            return (
              <Card key={g.category.id} className="overflow-hidden">
                <div className="flex items-center gap-3 border-b border-line px-4 py-3 sm:px-5">
                  <CategoryIcon category={g.category} size={30} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <h3 className="truncate text-sm font-semibold text-fg">{g.category.name}</h3>
                      <span className="tabular text-xs text-fg-3">
                        {owned}/{g.all.length}
                      </span>
                    </div>
                    <ProgressBar value={g.all.length ? owned / g.all.length : 0} height={3} className="mt-1.5 max-w-40" color={g.category.color} />
                  </div>
                  <span className="tabular text-xs text-fg-3">{ars(sum(g.rows.map(lineTotal)))}</span>
                </div>
                <ul className="divide-y divide-line">
                  {g.rows.map((e) => (
                    <EquipmentRow
                      key={e.id}
                      item={e}
                      upgrades={upgradesByItem.get(e.id) ?? []}
                      handlers={handlers}
                      highlight={highlight === e.id}
                      busy={actions.busy === e.id}
                    />
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {rows.map((e) => (
              <EquipmentRow
                key={e.id}
                item={e}
                upgrades={upgradesByItem.get(e.id) ?? []}
                handlers={handlers}
                showCategory
                highlight={highlight === e.id}
                busy={actions.busy === e.id}
              />
            ))}
          </ul>
        </Card>
      )}

      {tab !== 'upgrades' && rows.length > 0 && (
        <div className="mt-3 flex items-center justify-between px-1 text-xs text-fg-3">
          <span>
            {num(rows.length)} {rows.length === 1 ? 'equipo' : 'equipos'} en esta vista
          </span>
          <span>
            Total: <span className="tabular font-semibold text-fg">{ars(viewTotal)}</span>
          </span>
        </div>
      )}

      <EquipmentForm
        open={creating || editing !== null}
        equipment={editing}
        defaults={{ categoryId: category !== 'all' ? category : undefined, owned: tab === 'tengo' }}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        onSaved={setHighlight}
        onPrices={(e) => {
          setEditing(null);
          setPricesFor(e.id);
        }}
        onUpgrade={(e) => {
          setEditing(null);
          setUpgradeFor(e.id);
        }}
      />
      <PriceDialog equipmentId={pricesFor} onClose={() => setPricesFor(null)} />
      <UpgradeForm
        open={upgradeFor !== undefined || editingUpgrade !== null}
        upgrade={editingUpgrade}
        equipmentId={upgradeFor ?? null}
        onClose={() => {
          setUpgradeFor(undefined);
          setEditingUpgrade(null);
        }}
      />
      <CompleteUpgradeDialog upgrade={completing} onClose={() => setCompleting(null)} />
      {actions.dialogs}
    </div>
  );
}
