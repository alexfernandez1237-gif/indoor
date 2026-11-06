import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Menu, Search, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { Sidebar } from './Sidebar.tsx';
import { CommandPalette } from './CommandPalette.tsx';
import { Logo } from './Logo.tsx';
import { useData } from '../../store/DataProvider.tsx';
import { Button } from '../ui/Button.tsx';

export function AppShell() {
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState(false);
  const location = useLocation();
  const { error, refresh, loading } = useData();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearch((s) => !s);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    setDrawer(false);
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  return (
    <div className="min-h-dvh bg-bg">
      {/* Sidebar escritorio */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-line bg-surface lg:block">
        <Sidebar onSearch={() => setSearch(true)} />
      </aside>

      {/* Barra superior móvil */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-surface/85 px-3 backdrop-blur-md lg:hidden">
        <Button variant="ghost" size="icon" onClick={() => setDrawer(true)} aria-label="Abrir menú">
          <Menu size={18} />
        </Button>
        <div className="flex flex-1 items-center gap-2">
          <Logo size={26} />
          <span className="text-sm font-semibold tracking-tight">Indoor Manager</span>
        </div>
        <Button variant="ghost" size="icon" onClick={() => setSearch(true)} aria-label="Buscar">
          <Search size={18} />
        </Button>
      </header>

      {/* Drawer móvil */}
      {drawer &&
        createPortal(
          <div className="fixed inset-0 z-50 lg:hidden">
            <div className="absolute inset-0 animate-fade-in bg-[var(--overlay)]" onClick={() => setDrawer(false)} aria-hidden />
            <aside className="absolute inset-y-0 left-0 w-[82%] max-w-72 animate-slide-in-left overflow-y-auto border-r border-line bg-surface">
              <button
                onClick={() => setDrawer(false)}
                className="absolute top-4 right-3 rounded-md p-1.5 text-fg-3 hover:bg-surface-2 hover:text-fg"
                aria-label="Cerrar menú"
              >
                <X size={16} />
              </button>
              <Sidebar
                onNavigate={() => setDrawer(false)}
                onSearch={() => {
                  setDrawer(false);
                  setSearch(true);
                }}
              />
            </aside>
          </div>,
          document.body,
        )}

      <main className="lg:pl-64">
        <div className="mx-auto w-full max-w-[1280px] px-4 py-6 pb-24 sm:px-6 lg:px-10 lg:py-9">
          {error && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-fg">
              <span>{error}</span>
              <Button size="sm" onClick={() => void refresh()}>
                Reintentar
              </Button>
            </div>
          )}
          {loading ? <LoadingSkeleton /> : <Outlet />}
        </div>
      </main>

      <CommandPalette open={search} onClose={() => setSearch(false)} />
    </div>
  );
}

function LoadingSkeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-label="Cargando">
      <div className="h-8 w-48 rounded-lg bg-surface-2" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 rounded-xl bg-surface-2" />
        ))}
      </div>
      <div className="h-64 rounded-xl bg-surface-2" />
    </div>
  );
}
