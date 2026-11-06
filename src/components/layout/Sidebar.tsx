import { NavLink } from 'react-router-dom';
import {
  FolderKanban,
  History,
  LayoutDashboard,
  Moon,
  Package,
  Search,
  Settings,
  Sprout,
  StickyNote,
  Store,
  Sun,
  Tags,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useMemo } from 'react';
import { useData } from '../../store/DataProvider.tsx';
import { inScope, missingOf } from '../../../shared/calc.ts';
import { cn } from '../../lib/cn.ts';
import { useTheme } from '../../lib/theme.ts';
import { ProjectSwitcher } from './ProjectSwitcher.tsx';
import { Logo } from './Logo.tsx';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  count?: number;
  countLabel?: string;
}

export function Sidebar({ onNavigate, onSearch }: { onNavigate?: () => void; onSearch: () => void }) {
  const { data, scope } = useData();
  const [theme, setTheme] = useTheme();

  const counts = useMemo(
    () => ({
      missing: missingOf(inScope(data.equipment, scope)).length,
      batches: data.batches.filter((b) => scope === 'all' || b.projectId === scope || b.projectId === null).length,
    }),
    [data, scope],
  );

  const main: NavItem[] = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/equipamiento', label: 'Equipamiento', icon: Package, count: counts.missing, countLabel: 'por conseguir' },
    { to: '/produccion', label: 'Producción', icon: Sprout, count: counts.batches },
    { to: '/presupuesto', label: 'Presupuesto', icon: Wallet },
    { to: '/historial', label: 'Historial de compras', icon: History },
  ];
  const org: NavItem[] = [
    { to: '/proyectos', label: 'Proyectos', icon: FolderKanban },
    { to: '/categorias', label: 'Categorías', icon: Tags },
    { to: '/proveedores', label: 'Proveedores', icon: Store },
    { to: '/notas', label: 'Notas', icon: StickyNote },
  ];

  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

  return (
    <nav className="flex h-full flex-col gap-4 px-3 py-4" aria-label="Navegación principal">
      <div className="flex items-center gap-2.5 px-1.5">
        <Logo />
        <div className="leading-tight">
          <div className="text-sm font-semibold tracking-tight text-fg">Indoor Manager</div>
          <div className="text-[11px] text-fg-3">Equipo · compras · producción</div>
        </div>
      </div>

      <ProjectSwitcher onNavigate={onNavigate} />

      <button
        type="button"
        onClick={onSearch}
        className="flex h-8 items-center gap-2 rounded-lg border border-line px-2.5 text-[13px] text-fg-3 transition-colors hover:border-line-strong hover:text-fg-2"
      >
        <Search size={14} />
        <span className="flex-1 text-left">Buscar…</span>
        <kbd className="rounded border border-line bg-surface-2 px-1 font-sans text-[10px]">{isMac ? '⌘' : 'Ctrl'} K</kbd>
      </button>

      <div className="flex flex-col gap-0.5">
        {main.map((item) => (
          <Item key={item.to} item={item} onNavigate={onNavigate} />
        ))}
      </div>

      <div className="flex flex-col gap-0.5">
        <div className="px-2.5 pb-1 text-[11px] font-medium tracking-wide text-fg-3 uppercase">Organización</div>
        {org.map((item) => (
          <Item key={item.to} item={item} onNavigate={onNavigate} />
        ))}
      </div>

      <div className="mt-auto flex flex-col gap-0.5">
        <Item item={{ to: '/ajustes', label: 'Ajustes y copias', icon: Settings }} onNavigate={onNavigate} />
        <button
          type="button"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[13px] text-fg-2 transition-colors hover:bg-surface-2 hover:text-fg"
        >
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          {theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
        </button>
      </div>
    </nav>
  );
}

function Item({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.to === '/'}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'group relative flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors',
          isActive ? 'bg-surface-2 font-medium text-fg shadow-[var(--highlight)]' : 'text-fg-2 hover:bg-surface-2/60 hover:text-fg',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <span className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-r-full bg-accent" aria-hidden />}
          <Icon size={15} className={cn('shrink-0', isActive ? 'text-accent' : 'text-fg-3 group-hover:text-fg-2')} />
          <span className="flex-1 truncate">{item.label}</span>
          {item.count !== undefined && item.count > 0 && (
            <span
              className={cn('tabular rounded-md px-1.5 text-[11px]', item.countLabel ? 'bg-warning-soft text-warning' : 'text-fg-3')}
              title={item.countLabel ? `${item.count} ${item.countLabel}` : undefined}
            >
              {item.count}
            </span>
          )}
        </>
      )}
    </NavLink>
  );
}
