import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Copy, Download, Package, Pencil, Plus, Trash2 } from 'lucide-react';
import { useData } from '../store/DataProvider.tsx';
import { Card } from '../components/ui/Card.tsx';
import { Button } from '../components/ui/Button.tsx';
import { CategoryChip, ConditionBadge, Tag } from '../components/ui/Badge.tsx';
import { EmptyState, FilterSelect, PageHeader, SearchInput, Toolbar, td, th } from '../components/ui/Layout.tsx';
import { ActionMenu } from '../components/ui/Menu.tsx';
import { Modal } from '../components/ui/Modal.tsx';
import { useConfirm } from '../components/ui/Confirm.tsx';
import { useToast } from '../components/ui/Toast.tsx';
import { ItemForm } from '../components/forms/ItemForm.tsx';
import { api, photoUrl } from '../lib/api.ts';
import { ars, formatDate, matches, num } from '../lib/format.ts';
import { categoryIcon } from '../lib/icons.ts';
import { cn } from '../lib/cn.ts';
import { exportInventory } from '../lib/exports.ts';
import { useHighlight, useOpenParam } from '../lib/hooks.ts';
import { handleSubmitError } from '../lib/validation.ts';
import { inScope, itemTotal, sum } from '../../shared/calc.ts';
import { CONDITIONS, CONDITION_LABELS, type Condition, type InventoryItem } from '../../shared/schemas.ts';

type Sort = 'recent' | 'name' | 'price-desc' | 'price-asc' | 'date-desc' | 'date-asc';

const SORTS: { value: Sort; label: string }[] = [
  { value: 'recent', label: 'Orden: más recientes' },
  { value: 'name', label: 'Orden: nombre (A-Z)' },
  { value: 'price-desc', label: 'Orden: precio mayor a menor' },
  { value: 'price-asc', label: 'Orden: precio menor a mayor' },
  { value: 'date-desc', label: 'Orden: adquisición más nueva' },
  { value: 'date-asc', label: 'Orden: adquisición más vieja' },
];

export function Inventory() {
  const { data, scope, categoryById, projectById, supplierById, refresh, loading } = useData();
  const toast = useToast();
  const confirm = useConfirm();
  const [params, setParams] = useSearchParams();

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>(params.get('categoria') ?? 'all');
  const [condition, setCondition] = useState<'all' | Condition>('all');
  const [sort, setSort] = useState<Sort>('recent');
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [creating, setCreating] = useState(false);
  const [photo, setPhoto] = useState<InventoryItem | null>(null);
  const [highlight, setHighlight] = useHighlight();

  useEffect(() => {
    const c = params.get('categoria');
    const isNew = params.get('new');
    if (c || isNew) {
      if (c) setCategory(c);
      if (isNew) setCreating(true);
      const next = new URLSearchParams(params);
      next.delete('categoria');
      next.delete('new');
      setParams(next, { replace: true });
    }
  }, [params, setParams]);

  useOpenParam((id) => {
    const item = data.items.find((i) => i.id === id);
    if (item) {
      setHighlight(id);
      setEditing(item);
    }
  }, !loading);

  const scoped = useMemo(() => inScope(data.items, scope), [data.items, scope]);
  const rows = useMemo(() => {
    const filtered = scoped.filter(
      (i) =>
        (category === 'all' || i.categoryId === category) &&
        (condition === 'all' || i.condition === condition) &&
        matches(query, i.name, i.brand, i.model, i.location, i.notes, categoryById.get(i.categoryId)?.name, i.supplierId ? supplierById.get(i.supplierId)?.name : ''),
    );
    const sorted = [...filtered];
    switch (sort) {
      case 'name':
        sorted.sort((a, b) => a.name.localeCompare(b.name, 'es'));
        break;
      case 'price-desc':
        sorted.sort((a, b) => itemTotal(b) - itemTotal(a));
        break;
      case 'price-asc':
        sorted.sort((a, b) => itemTotal(a) - itemTotal(b));
        break;
      case 'date-desc':
        sorted.sort((a, b) => (b.acquiredAt ?? '').localeCompare(a.acquiredAt ?? ''));
        break;
      case 'date-asc':
        sorted.sort((a, b) => (a.acquiredAt ?? '9999').localeCompare(b.acquiredAt ?? '9999'));
        break;
      default:
        sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    return sorted;
  }, [scoped, category, condition, query, sort, categoryById, supplierById]);

  const totalValue = sum(rows.map(itemTotal));
  const totalUnits = rows.reduce((a, i) => a + i.quantity, 0);
  const filtersActive = query !== '' || category !== 'all' || condition !== 'all';

  const duplicate = async (item: InventoryItem) => {
    try {
      const copy = await api.duplicateItem(item.id);
      await refresh();
      setHighlight(copy.id);
      toast.success('Equipo duplicado');
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    }
  };

  const remove = async (item: InventoryItem) => {
    const ok = await confirm({
      title: 'Eliminar equipo',
      message: (
        <>
          ¿Eliminar <strong className="text-fg">{item.name}</strong> de tu inventario? Esta acción no se puede deshacer
          {item.countsAsPurchase ? ' y dejará de sumar a lo invertido.' : '.'}
        </>
      ),
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.remove('items', item.id);
      await refresh();
      toast.success('Equipo eliminado');
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    }
  };

  const menu = (item: InventoryItem) => (
    <ActionMenu
      items={[
        { label: 'Editar', icon: Pencil, onClick: () => setEditing(item) },
        { label: 'Duplicar', icon: Copy, onClick: () => void duplicate(item) },
        { label: 'Eliminar', icon: Trash2, onClick: () => void remove(item), danger: true, separatorBefore: true },
      ]}
    />
  );

  const thumb = (item: InventoryItem, size = 36) => {
    const cat = categoryById.get(item.categoryId);
    const Icon = categoryIcon(cat?.icon);
    return item.hasPhoto ? (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setPhoto(item);
        }}
        className="shrink-0 overflow-hidden rounded-lg border border-line"
        style={{ width: size, height: size }}
        aria-label={`Ver foto de ${item.name}`}
      >
        <img src={photoUrl(item.id, item.updatedAt)} alt="" loading="lazy" className="h-full w-full object-cover" />
      </button>
    ) : (
      <span className="flex shrink-0 items-center justify-center rounded-lg border border-line bg-surface-2" style={{ width: size, height: size }}>
        <Icon size={15} style={{ color: cat?.color }} />
      </span>
    );
  };

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Mi equipamiento"
        description={`${num(rows.length)} ${rows.length === 1 ? 'elemento' : 'elementos'} · ${num(totalUnits)} unidades · valor ${ars(totalValue)}`}
        actions={
          <>
            <Button icon={Download} onClick={() => exportInventory(rows, data)} disabled={rows.length === 0}>
              Exportar CSV
            </Button>
            <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
              Agregar equipo
            </Button>
          </>
        }
      />

      <Toolbar>
        <SearchInput value={query} onChange={setQuery} placeholder="Buscar por nombre, marca, ubicación…" className="col-span-2 sm:w-72" />
        <FilterSelect
          label="Categoría"
          value={category}
          onChange={setCategory}
          options={[{ value: 'all', label: 'Todas las categorías' }, ...data.categories.map((c) => ({ value: c.id, label: c.name }))]}
          className="sm:w-52"
        />
        <FilterSelect
          label="Estado"
          value={condition}
          onChange={setCondition}
          options={[{ value: 'all', label: 'Todos los estados' }, ...CONDITIONS.map((c) => ({ value: c, label: CONDITION_LABELS[c] }))]}
          className="sm:w-40"
        />
        <FilterSelect label="Ordenar" value={sort} onChange={setSort} options={SORTS} className="col-span-2 sm:col-span-1 sm:w-52" />
        {filtersActive && (
          <Button
            variant="ghost"
            size="sm"
            className="col-span-2 sm:col-span-1"
            onClick={() => {
              setQuery('');
              setCategory('all');
              setCondition('all');
            }}
          >
            Limpiar filtros
          </Button>
        )}
      </Toolbar>

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState
            icon={Package}
            title={scoped.length === 0 ? 'Todavía no registraste equipamiento' : 'No hay resultados'}
            description={scoped.length === 0 ? 'Agregá los equipos que ya tenés: luces, carpa, extractores, medidores…' : 'Probá con otros filtros o términos de búsqueda.'}
            action={
              scoped.length === 0 ? (
                <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
                  Agregar equipo
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {/* Tabla (escritorio) */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead className="border-b border-line bg-surface-2/50">
                  <tr>
                    <th className={th}>Equipo</th>
                    <th className={th}>Categoría</th>
                    <th className={cn(th, 'text-right')}>Cant.</th>
                    <th className={cn(th, 'text-right')}>Precio unit.</th>
                    <th className={cn(th, 'text-right')}>Total</th>
                    <th className={th}>Estado</th>
                    <th className={cn(th, 'hidden xl:table-cell')}>Ubicación</th>
                    <th className={cn(th, 'hidden lg:table-cell')}>Adquirido</th>
                    <th className={th}>
                      <span className="sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((item) => (
                    <tr
                      key={item.id}
                      data-row-id={item.id}
                      onClick={() => setEditing(item)}
                      className={cn('cursor-pointer transition-colors hover:bg-surface-2/60', highlight === item.id && 'animate-highlight')}
                    >
                      <td className={td}>
                        <div className="flex items-center gap-3">
                          {thumb(item)}
                          <div className="min-w-0">
                            <div className="max-w-[260px] truncate font-medium text-fg">{item.name}</div>
                            <div className="max-w-[260px] truncate text-xs text-fg-3">
                              {[item.brand, item.model, scope === 'all' ? projectById.get(item.projectId)?.name : null].filter(Boolean).join(' · ') || '—'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className={td}>
                        <CategoryChip category={categoryById.get(item.categoryId)} className="max-w-[180px]" />
                      </td>
                      <td className={cn(td, 'tabular text-right')}>{item.quantity}</td>
                      <td className={cn(td, 'tabular text-right text-fg-2')}>{ars(item.unitPrice)}</td>
                      <td className={cn(td, 'tabular text-right font-medium')}>{ars(itemTotal(item))}</td>
                      <td className={td}>
                        <ConditionBadge condition={item.condition} />
                      </td>
                      <td className={cn(td, 'hidden max-w-[160px] truncate text-fg-2 xl:table-cell')}>{item.location || '—'}</td>
                      <td className={cn(td, 'hidden whitespace-nowrap text-fg-2 lg:table-cell')}>{formatDate(item.acquiredAt)}</td>
                      <td className={cn(td, 'w-10')} onClick={(e) => e.stopPropagation()}>
                        {menu(item)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Tarjetas (móvil) */}
            <ul className="divide-y divide-line md:hidden">
              {rows.map((item) => (
                <li
                  key={item.id}
                  data-row-id={item.id}
                  onClick={() => setEditing(item)}
                  className={cn('flex cursor-pointer gap-3 px-4 py-3 active:bg-surface-2', highlight === item.id && 'animate-highlight')}
                >
                  {thumb(item, 44)}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-fg">{item.name}</div>
                        <div className="truncate text-xs text-fg-3">{[item.brand, item.model, item.location].filter(Boolean).join(' · ') || '—'}</div>
                      </div>
                      <div onClick={(e) => e.stopPropagation()}>{menu(item)}</div>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <CategoryChip category={categoryById.get(item.categoryId)} />
                      <ConditionBadge condition={item.condition} />
                      {item.quantity > 1 && <Tag>×{item.quantity}</Tag>}
                      <span className="tabular ml-auto text-sm font-medium">{ars(itemTotal(item))}</span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>

            <div className="flex items-center justify-between border-t border-line bg-surface-2/40 px-4 py-2.5 text-xs text-fg-3">
              <span>
                {rows.length} de {scoped.length} elementos
              </span>
              <span>
                Valor total: <span className="tabular font-semibold text-fg">{ars(totalValue)}</span>
              </span>
            </div>
          </>
        )}
      </Card>

      <ItemForm
        open={creating || editing !== null}
        item={editing}
        defaults={{ categoryId: category !== 'all' ? category : undefined }}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        onSaved={(id) => setHighlight(id)}
      />

      <Modal open={photo !== null} onClose={() => setPhoto(null)} title={photo?.name ?? ''} size="lg">
        {photo && <img src={photoUrl(photo.id, photo.updatedAt)} alt={photo.name} className="mx-auto max-h-[65vh] rounded-lg object-contain" />}
      </Modal>
    </div>
  );
}
