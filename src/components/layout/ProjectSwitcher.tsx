import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronsUpDown, FolderKanban, Layers } from 'lucide-react';
import { useData } from '../../store/DataProvider.tsx';
import { cn } from '../../lib/cn.ts';

export function ProjectSwitcher({ onNavigate }: { onNavigate?: () => void }) {
  const { data, scope, setScope, activeProject } = useData();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const choose = (id: string) => {
    setScope(id);
    setOpen(false);
    onNavigate?.();
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 rounded-lg border border-line bg-surface-2 px-2.5 py-2 text-left transition-colors hover:border-line-strong"
      >
        <span
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md"
          style={{ background: activeProject ? `${activeProject.color}22` : 'var(--surface-3)' }}
        >
          {activeProject ? (
            <span className="h-2 w-2 rounded-full" style={{ background: activeProject.color }} />
          ) : (
            <Layers size={13} className="text-fg-2" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] leading-none text-fg-3">Proyecto</span>
          <span className="mt-0.5 block truncate text-[13px] font-medium text-fg">{activeProject?.name ?? 'Todos los proyectos'}</span>
        </span>
        <ChevronsUpDown size={14} className="text-fg-3" />
      </button>
      {open && (
        <div className="absolute inset-x-0 top-full z-40 mt-1 animate-pop-in rounded-xl border border-line-strong bg-surface-2 p-1 shadow-card" role="listbox">
          <Option selected={scope === 'all'} onClick={() => choose('all')} label="Todos los proyectos" icon={<Layers size={13} className="text-fg-3" />} />
          <div className="my-1 h-px bg-line" />
          <div className="max-h-64 overflow-y-auto">
            {data.projects.map((p) => (
              <Option
                key={p.id}
                selected={scope === p.id}
                onClick={() => choose(p.id)}
                label={p.name}
                icon={<span className="mx-[3px] h-2 w-2 rounded-full" style={{ background: p.color }} />}
              />
            ))}
          </div>
          <div className="my-1 h-px bg-line" />
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              navigate('/proyectos');
              onNavigate?.();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] text-fg-2 hover:bg-surface-3 hover:text-fg"
          >
            <FolderKanban size={13} /> Administrar proyectos
          </button>
        </div>
      )}
    </div>
  );
}

function Option({ selected, onClick, label, icon }: { selected: boolean; onClick: () => void; label: string; icon: ReactNode }) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-surface-3',
        selected ? 'text-fg' : 'text-fg-2',
      )}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {selected && <Check size={13} className="text-accent" />}
    </button>
  );
}
