import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  CircleCheck,
  CircleDashed,
  CornerDownLeft,
  FolderKanban,
  Rocket,
  Sprout,
  History,
  LayoutDashboard,
  Package,
  Plus,
  Search,
  Settings,
  ShoppingCart,
  StickyNote,
  Store,
  Tags,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useData } from '../../store/DataProvider.tsx';
import { ars, matches } from '../../lib/format.ts';
import { cn } from '../../lib/cn.ts';
import { active as activeEquipment, lineTotal } from '../../../shared/calc.ts';

interface Result {
  id: string;
  group: string;
  title: string;
  subtitle?: string;
  meta?: string;
  icon: LucideIcon;
  run: () => void;
}

const MAX_PER_GROUP = 6;

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, categoryById, supplierById, projectById, scope, setScope } = useData();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActive(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const go = (path: string, projectId?: string | null) => {
    if (projectId && scope !== 'all' && scope !== projectId) setScope(projectId);
    navigate(path);
    onClose();
  };

  const results = useMemo<Result[]>(() => {
    const q = query.trim();
    const nav: Result[] = [
      { id: 'nav-dash', group: 'Ir a', title: 'Dashboard', icon: LayoutDashboard, run: () => go('/') },
      { id: 'nav-items', group: 'Ir a', title: 'Equipamiento', icon: Package, run: () => go('/equipamiento') },
      { id: 'nav-missing', group: 'Ir a', title: 'Lo que me falta', icon: ShoppingCart, run: () => go('/equipamiento?tab=falta') },
      { id: 'nav-upgrades', group: 'Ir a', title: 'Metas de upgrade', icon: Rocket, run: () => go('/equipamiento?tab=upgrades') },
      { id: 'nav-production', group: 'Ir a', title: 'Producción por tanda', icon: Sprout, run: () => go('/produccion') },
      { id: 'nav-budget', group: 'Ir a', title: 'Presupuesto', icon: Wallet, run: () => go('/presupuesto') },
      { id: 'nav-history', group: 'Ir a', title: 'Historial de compras', icon: History, run: () => go('/historial') },
      { id: 'nav-projects', group: 'Ir a', title: 'Proyectos', icon: FolderKanban, run: () => go('/proyectos') },
      { id: 'nav-cats', group: 'Ir a', title: 'Categorías', icon: Tags, run: () => go('/categorias') },
      { id: 'nav-sup', group: 'Ir a', title: 'Proveedores', icon: Store, run: () => go('/proveedores') },
      { id: 'nav-notes', group: 'Ir a', title: 'Notas', icon: StickyNote, run: () => go('/notas') },
      { id: 'nav-settings', group: 'Ir a', title: 'Ajustes y copias de seguridad', icon: Settings, run: () => go('/ajustes') },
      { id: 'new-item', group: 'Acciones', title: 'Agregar equipo', icon: Plus, run: () => go('/equipamiento?new=1') },
      { id: 'new-upgrade', group: 'Acciones', title: 'Nueva meta de upgrade', icon: Plus, run: () => go('/equipamiento?tab=upgrades&new=upgrade') },
      { id: 'new-batch', group: 'Acciones', title: 'Calcular una tanda', icon: Plus, run: () => go('/produccion/nueva') },
      { id: 'new-expense', group: 'Acciones', title: 'Registrar gasto', icon: Plus, run: () => go('/presupuesto?new=1') },
      { id: 'new-note', group: 'Acciones', title: 'Nueva nota', icon: Plus, run: () => go('/notas?new=1') },
    ];
    if (!q) return nav;

    const out: Result[] = [];
    const push = (list: Result[]) => out.push(...list.slice(0, MAX_PER_GROUP));

    push(
      activeEquipment(data.equipment)
        .filter((i) =>
          matches(q, i.name, i.detail, i.notes, categoryById.get(i.categoryId)?.name, i.supplierId ? supplierById.get(i.supplierId)?.name : ''),
        )
        .map((i) => ({
          id: `i-${i.id}`,
          group: 'Equipamiento',
          title: i.name,
          subtitle: [i.owned ? 'Lo tengo' : 'Me falta', i.detail, projectById.get(i.projectId)?.name].filter(Boolean).join(' · '),
          meta: i.price > 0 ? ars(lineTotal(i)) : undefined,
          icon: i.owned ? CircleCheck : CircleDashed,
          run: () => go(`/equipamiento?open=${i.id}`, i.projectId),
        })),
    );
    push(
      data.upgrades
        .filter((u) => !u.done && matches(q, u.name, u.detail, u.notes))
        .map((u) => ({
          id: `u-${u.id}`,
          group: 'Metas de upgrade',
          title: u.name,
          subtitle: data.equipment.find((e) => e.id === u.equipmentId)?.name,
          meta: u.price > 0 ? ars(u.price) : undefined,
          icon: Rocket,
          run: () => go(`/equipamiento?open=${u.id}`),
        })),
    );
    push(
      data.batches
        .filter((b) => matches(q, b.name, b.notes))
        .map((b) => ({
          id: `b-${b.id}`,
          group: 'Producción',
          title: b.name,
          subtitle: `${b.durationWeeks} semanas`,
          icon: Sprout,
          run: () => go(`/produccion/${b.id}`),
        })),
    );
    push(
      data.expenses
        .filter((e) => matches(q, e.description, e.notes))
        .map((e) => ({
          id: `e-${e.id}`,
          group: 'Gastos',
          title: e.description,
          subtitle: projectById.get(e.projectId)?.name,
          meta: ars(e.amount),
          icon: Wallet,
          run: () => go(`/historial?open=expense:${e.id}`, e.projectId),
        })),
    );
    push(
      data.suppliers
        .filter((s) => matches(q, s.name, s.website, s.notes, s.address))
        .map((s) => ({
          id: `s-${s.id}`,
          group: 'Proveedores',
          title: s.name,
          subtitle: s.website || s.phone || s.email,
          icon: Store,
          run: () => go(`/proveedores?open=${s.id}`),
        })),
    );
    push(
      data.notes
        .filter((n) => matches(q, n.title, n.content))
        .map((n) => ({
          id: `n-${n.id}`,
          group: 'Notas',
          title: n.title,
          subtitle: n.content.slice(0, 80),
          icon: StickyNote,
          run: () => go(`/notas?open=${n.id}`, n.projectId),
        })),
    );
    push(
      data.projects
        .filter((p) => matches(q, p.name, p.description))
        .map((p) => ({
          id: `prj-${p.id}`,
          group: 'Proyectos',
          title: p.name,
          subtitle: 'Cambiar a este proyecto',
          icon: FolderKanban,
          run: () => {
            setScope(p.id);
            go('/');
          },
        })),
    );
    push(
      data.categories
        .filter((c) => matches(q, c.name))
        .map((c) => ({
          id: `c-${c.id}`,
          group: 'Categorías',
          title: c.name,
          subtitle: 'Ver equipamiento de esta categoría',
          icon: Tags,
          run: () => go(`/equipamiento?categoria=${c.id}`),
        })),
    );
    push(nav.filter((n) => matches(q, n.title)));
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, data, categoryById, supplierById, projectById, scope]);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  if (!open) return null;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(results.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      results[active]?.run();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  let lastGroup = '';

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center p-3 pt-[10vh] sm:p-6 sm:pt-[12vh]">
      <div className="absolute inset-0 animate-fade-in bg-[var(--overlay)] backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Buscador global"
        className="relative w-full max-w-xl animate-pop-in overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-card"
        onKeyDown={onKeyDown}
      >
        <div className="flex items-center gap-2.5 border-b border-line px-4">
          <Search size={16} className="text-fg-3" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar equipos, pendientes, proveedores, notas…"
            className="h-12 flex-1 bg-transparent text-[15px] text-fg outline-none placeholder:text-fg-3"
            aria-label="Buscar"
          />
          <kbd className="rounded border border-line px-1.5 py-0.5 text-[10px] text-fg-3">Esc</kbd>
        </div>
        <div ref={listRef} className="max-h-[60vh] overflow-y-auto p-1.5">
          {results.length === 0 && <div className="px-3 py-10 text-center text-sm text-fg-3">Sin resultados para “{query}”</div>}
          {results.map((r, idx) => {
            const header = r.group !== lastGroup ? r.group : null;
            lastGroup = r.group;
            const Icon = r.icon;
            return (
              <div key={r.id}>
                {header && <div className="px-2.5 pt-2.5 pb-1 text-[11px] font-medium text-fg-3">{header}</div>}
                <button
                  type="button"
                  data-index={idx}
                  onMouseMove={() => setActive(idx)}
                  onClick={() => r.run()}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors',
                    idx === active ? 'bg-surface-3' : 'hover:bg-surface-2',
                  )}
                >
                  <Icon size={15} className="shrink-0 text-fg-3" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-fg">{r.title}</span>
                    {r.subtitle && <span className="block truncate text-xs text-fg-3">{r.subtitle}</span>}
                  </span>
                  {r.meta && <span className="tabular text-xs text-fg-2">{r.meta}</span>}
                  {idx === active && <CornerDownLeft size={13} className="text-fg-3" />}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );
}
