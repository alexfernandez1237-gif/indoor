import { useState, type FormEvent } from 'react';
import { Copy, ExternalLink, LineChart, Pencil, Plus, Receipt, Rocket, Trash2 } from 'lucide-react';
import { useData } from '../../store/DataProvider.tsx';
import { ActionMenu } from '../ui/Menu.tsx';
import { CategoryIcon, PriorityBadge, Tag } from '../ui/Badge.tsx';
import { Button } from '../ui/Button.tsx';
import { MoneyInput, Select } from '../ui/Field.tsx';
import { useToast } from '../ui/Toast.tsx';
import { CheckButton } from './CheckButton.tsx';
import { api, photoUrl } from '../../lib/api.ts';
import { ars, parseMoney } from '../../lib/format.ts';
import { cn } from '../../lib/cn.ts';
import { handleSubmitError, validate } from '../../lib/validation.ts';
import { lineTotal } from '../../../shared/calc.ts';
import { equipmentInput, type Equipment, type Upgrade } from '../../../shared/schemas.ts';

export interface RowHandlers {
  onToggle: (e: Equipment) => void;
  onEdit: (e: Equipment) => void;
  onDuplicate: (e: Equipment) => void;
  onDelete: (e: Equipment) => void;
  onPrices: (e: Equipment) => void;
  onUpgrade: (e: Equipment) => void;
  onPaid: (e: Equipment) => void;
}

export function EquipmentRow({
  item,
  upgrades,
  handlers,
  showCategory,
  highlight,
  busy,
}: {
  item: Equipment;
  upgrades: Upgrade[];
  handlers: RowHandlers;
  showCategory?: boolean;
  highlight?: boolean;
  busy?: boolean;
}) {
  const { data, categoryById, supplierById, projectById, scope } = useData();
  const category = categoryById.get(item.categoryId);
  const supplier = item.supplierId ? supplierById.get(item.supplierId) : undefined;
  const openUpgrade = upgrades.find((u) => !u.done);
  const subtitle = [item.detail, supplier?.name, scope === 'all' && data.projects.length > 1 ? projectById.get(item.projectId)?.name : null].filter(Boolean).join(' · ');

  return (
    <li
      data-row-id={item.id}
      onClick={() => handlers.onEdit(item)}
      className={cn(
        'group flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2/70 sm:px-5',
        highlight && 'animate-highlight',
      )}
    >
      <CheckButton checked={item.owned} onToggle={() => handlers.onToggle(item)} label={`${item.name}: ${item.owned ? 'lo tengo' : 'me falta'}`} disabled={busy} />

      {item.hasPhoto ? (
        <img src={photoUrl(item.id, item.updatedAt)} alt="" loading="lazy" className="h-9 w-9 shrink-0 rounded-[10px] border border-line object-cover" />
      ) : (
        showCategory && <CategoryIcon category={category} size={36} />
      )}

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className={cn('truncate text-sm font-medium', item.owned ? 'text-fg' : 'text-fg')}>{item.name}</span>
          {item.quantity > 1 && <span className="tabular shrink-0 text-xs text-fg-3">×{item.quantity}</span>}
        </div>
        <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5">
          {subtitle && <span className="truncate text-xs text-fg-3">{subtitle}</span>}
          {!item.owned && <span className="sm:hidden"><PriorityBadge priority={item.priority} /></span>}
          {openUpgrade && (
            <Tag className="max-w-[220px] border-transparent bg-[color-mix(in_srgb,var(--chart-4)_14%,transparent)]" title={`Meta de upgrade: ${openUpgrade.name}`}>
              <Rocket size={11} className="shrink-0 text-[var(--chart-4)]" />
              <span className="truncate">{openUpgrade.name}</span>
            </Tag>
          )}
        </div>
      </div>

      <div className="hidden shrink-0 items-center gap-2 sm:flex">
        {!item.owned && <PriorityBadge priority={item.priority} />}
        {item.url && (
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="flex h-7 w-7 items-center justify-center rounded-md text-fg-3 transition-colors hover:bg-surface-3 hover:text-accent"
            title="Abrir link de compra"
            aria-label={`Abrir link de compra de ${item.name}`}
          >
            <ExternalLink size={14} />
          </a>
        )}
      </div>

      <div className="w-24 shrink-0 text-right sm:w-28">
        <div className={cn('tabular text-sm font-medium', item.price > 0 ? 'text-fg' : 'text-fg-3')}>{item.price > 0 ? ars(lineTotal(item)) : 'Sin precio'}</div>
        {item.quantity > 1 && item.price > 0 && <div className="tabular text-[11px] text-fg-3">{ars(item.price)} c/u</div>}
      </div>

      <div onClick={(e) => e.stopPropagation()} className="shrink-0">
        <ActionMenu
          items={[
            { label: 'Editar', icon: Pencil, onClick: () => handlers.onEdit(item) },
            { label: '¿Cuánto pagaste?', icon: Receipt, onClick: () => handlers.onPaid(item), hidden: !item.owned },
            { label: 'Meta de upgrade', icon: Rocket, onClick: () => handlers.onUpgrade(item), hidden: !item.owned },
            { label: 'Historial de precios', icon: LineChart, onClick: () => handlers.onPrices(item), hidden: item.owned },
            { label: 'Abrir link de compra', icon: ExternalLink, onClick: () => window.open(item.url, '_blank', 'noopener'), hidden: !item.url },
            { label: 'Duplicar', icon: Copy, onClick: () => handlers.onDuplicate(item) },
            { label: 'Eliminar', icon: Trash2, onClick: () => handlers.onDelete(item), danger: true, separatorBefore: true },
          ]}
        />
      </div>
    </li>
  );
}

const LAST_CATEGORY_KEY = 'im-last-category';

/** Agregado rápido: nombre + categoría + precio opcional. */
export function QuickAdd({ owned, defaultCategoryId, onCreated }: { owned: boolean; defaultCategoryId?: string; onCreated?: (id: string) => void }) {
  const { data, defaultProjectId, refresh } = useData();
  const toast = useToast();
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [categoryId, setCategoryId] = useState(() => {
    if (defaultCategoryId) return defaultCategoryId;
    try {
      return localStorage.getItem(LAST_CATEGORY_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      projectId: defaultProjectId,
      categoryId,
      name,
      price: price.trim() === '' ? 0 : parseMoney(price),
      owned,
    };
    const result = validate(equipmentInput, payload);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setSaving(true);
    try {
      const created = await api.create('equipment', payload);
      await refresh();
      try {
        localStorage.setItem(LAST_CATEGORY_KEY, categoryId);
      } catch {
        /* sin almacenamiento */
      }
      toast.success(owned ? `${name.trim()} agregado a lo que tenés` : `${name.trim()} agregado a lo que te falta`);
      setName('');
      setPrice('');
      setErrors({});
      onCreated?.(created.id);
      (document.getElementById('quick-add-name') as HTMLInputElement | null)?.focus();
    } catch (err) {
      handleSubmitError(err, setErrors, toast.error);
    } finally {
      setSaving(false);
    }
  };

  const firstError = errors.name ?? errors.categoryId ?? errors.price ?? errors.projectId;

  return (
    <form onSubmit={submit} noValidate className="card-surface mb-4 rounded-2xl p-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-2 pl-2">
          <Plus size={16} className="shrink-0 text-accent" />
          <input
            id="quick-add-name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setErrors({});
            }}
            placeholder={owned ? 'Anotá algo que ya tenés…' : 'Anotá algo que te falta…'}
            aria-label={owned ? 'Nombre del equipo que ya tenés' : 'Nombre del equipo que te falta'}
            aria-invalid={!!errors.name || undefined}
            className="h-10 min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-3"
          />
        </div>
        <div className="grid grid-cols-[1fr_120px_auto] gap-2 sm:flex sm:items-center">
          <div className="sm:w-48">
            <Select
              value={categoryId}
              invalid={!!errors.categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setErrors({});
              }}
              aria-label="Categoría"
              className="text-[13px]"
            >
              <option value="">Categoría…</option>
              {data.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="sm:w-32">
            <MoneyInput value={price} onChange={setPrice} placeholder="Precio" aria-label="Precio unitario (opcional)" invalid={!!errors.price} />
          </div>
          <Button type="submit" variant="primary" loading={saving}>
            Agregar
          </Button>
        </div>
      </div>
      {firstError && (
        <p role="alert" className="px-2 pt-1.5 text-xs text-danger">
          {firstError}
        </p>
      )}
    </form>
  );
}
