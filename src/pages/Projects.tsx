import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FolderKanban, LayoutDashboard, Pencil, Plus, Trash2 } from 'lucide-react';
import { useData } from '../store/DataProvider.tsx';
import { Card, ProgressBar } from '../components/ui/Card.tsx';
import { Button } from '../components/ui/Button.tsx';
import { Tag } from '../components/ui/Badge.tsx';
import { PageHeader } from '../components/ui/Layout.tsx';
import { ActionMenu } from '../components/ui/Menu.tsx';
import { useConfirm } from '../components/ui/Confirm.tsx';
import { useToast } from '../components/ui/Toast.tsx';
import { ProjectForm } from '../components/forms/SimpleForms.tsx';
import { api } from '../lib/api.ts';
import { ars, pct } from '../lib/format.ts';
import { cn } from '../lib/cn.ts';
import { handleSubmitError } from '../lib/validation.ts';
import { computeStats } from '../../shared/calc.ts';
import type { Project } from '../../shared/schemas.ts';

export function Projects() {
  const { data, scope, setScope, refresh } = useData();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [editing, setEditing] = useState<Project | null>(null);
  const [creating, setCreating] = useState(false);

  const cards = useMemo(() => data.projects.map((p) => ({ project: p, stats: computeStats(data, p.id) })), [data]);

  const open = (p: Project) => {
    setScope(p.id);
    navigate('/');
  };

  const remove = async (p: Project, itemCount: number) => {
    if (data.projects.length <= 1) {
      toast.error('Debe existir al menos un proyecto');
      return;
    }
    const ok = await confirm({
      title: 'Eliminar proyecto',
      message: (
        <>
          Se eliminará <strong className="text-fg">{p.name}</strong> junto con todo su inventario, lista de compras, gastos y notas
          {itemCount > 0 ? ` (${itemCount} registros)` : ''}. Esta acción no se puede deshacer.
        </>
      ),
      confirmLabel: 'Eliminar proyecto',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.remove('projects', p.id);
      if (scope === p.id) setScope('all');
      await refresh();
      toast.success('Proyecto eliminado');
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    }
  };

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Proyectos"
        description="Organizá tu equipamiento en proyectos independientes, cada uno con su inventario, compras y presupuesto."
        actions={
          <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
            Nuevo proyecto
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {cards.map(({ project: p, stats: s }) => {
          const records = s.inventoryCount + s.pendingCount + s.boughtFromListCount + s.discardedCount;
          return (
            <Card key={p.id} className={cn('group flex flex-col overflow-hidden transition-colors hover:border-line-strong', scope === p.id && 'border-accent/50')}>
              <div className="h-1 w-full" style={{ background: p.color }} />
              <div className="flex flex-1 flex-col p-5">
                <div className="flex items-start justify-between gap-2">
                  <button type="button" onClick={() => open(p)} className="min-w-0 text-left">
                    <h3 className="truncate text-[15px] font-semibold tracking-tight text-fg hover:underline">{p.name}</h3>
                    {p.description && <p className="mt-0.5 line-clamp-2 text-xs text-fg-3">{p.description}</p>}
                  </button>
                  <div className="flex items-center gap-1">
                    {scope === p.id && <Tag className="border-transparent bg-accent-soft">Activo</Tag>}
                    <ActionMenu
                      items={[
                        { label: 'Ver dashboard', icon: LayoutDashboard, onClick: () => open(p) },
                        { label: 'Editar', icon: Pencil, onClick: () => setEditing(p) },
                        { label: 'Eliminar', icon: Trash2, onClick: () => void remove(p, records), danger: true, separatorBefore: true },
                      ]}
                    />
                  </div>
                </div>

                <div className="mt-5">
                  <div className="mb-1.5 flex items-baseline justify-between text-xs">
                    <span className="text-fg-3">Avance</span>
                    <span className="tabular font-semibold text-fg">{pct(s.completionByCount)}</span>
                  </div>
                  <ProgressBar value={s.completionByCount} color={p.color} />
                </div>

                <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
                  <div>
                    <dt className="text-fg-3">Equipos</dt>
                    <dd className="tabular mt-0.5 text-sm text-fg">{s.inventoryCount}</dd>
                  </div>
                  <div>
                    <dt className="text-fg-3">Pendientes</dt>
                    <dd className="tabular mt-0.5 text-sm text-fg">{s.pendingCount}</dd>
                  </div>
                  <div>
                    <dt className="text-fg-3">Invertido</dt>
                    <dd className="tabular mt-0.5 text-sm text-fg">{ars(s.invested)}</dd>
                  </div>
                  <div>
                    <dt className="text-fg-3">Falta comprar</dt>
                    <dd className="tabular mt-0.5 text-sm text-fg">{ars(s.pendingCost)}</dd>
                  </div>
                </dl>

                <div className="mt-5 border-t border-line pt-3 text-xs">
                  {s.budget > 0 ? (
                    <div>
                      <div className="mb-1.5 flex justify-between text-fg-3">
                        <span>Presupuesto {ars(s.budget)}</span>
                        <span className={cn('tabular', s.budgetUsedPct > 1 ? 'text-danger' : 'text-fg-2')}>{pct(s.budgetUsedPct)} usado</span>
                      </div>
                      <ProgressBar value={s.budgetUsedPct} height={4} color={s.budgetUsedPct > 1 ? 'var(--danger)' : 'var(--chart-3)'} />
                    </div>
                  ) : (
                    <span className="text-fg-3">Sin presupuesto definido</span>
                  )}
                </div>
              </div>
            </Card>
          );
        })}

        <button
          type="button"
          onClick={() => setCreating(true)}
          className="flex min-h-[240px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong text-sm text-fg-3 transition-colors hover:border-accent hover:text-fg"
        >
          <FolderKanban size={20} />
          Crear proyecto
        </button>
      </div>

      <ProjectForm
        open={creating || editing !== null}
        project={editing}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
      />
    </div>
  );
}
