import { useMemo } from 'react';
import { ArrowRight, Check, ExternalLink, Pencil, Rocket, Trash2, Undo2 } from 'lucide-react';
import { useData } from '../../store/DataProvider.tsx';
import { Card } from '../ui/Card.tsx';
import { Button } from '../ui/Button.tsx';
import { CategoryIcon, PriorityBadge } from '../ui/Badge.tsx';
import { EmptyState } from '../ui/Layout.tsx';
import { ActionMenu } from '../ui/Menu.tsx';
import { useConfirm } from '../ui/Confirm.tsx';
import { useToast } from '../ui/Toast.tsx';
import { api } from '../../lib/api.ts';
import { ars, formatDate, matches } from '../../lib/format.ts';
import { cn } from '../../lib/cn.ts';
import { handleSubmitError } from '../../lib/validation.ts';
import { comparePriority, lineTotal, ownedOf, upgradeCost, upgradesInScope } from '../../../shared/calc.ts';
import type { Upgrade } from '../../../shared/schemas.ts';

export function UpgradesPanel({
  query,
  onNew,
  onEdit,
  onComplete,
  highlight,
}: {
  query: string;
  onNew: () => void;
  onEdit: (u: Upgrade) => void;
  onComplete: (u: Upgrade) => void;
  highlight?: string | null;
}) {
  const { data, scope, categoryById, refresh } = useData();
  const toast = useToast();
  const confirm = useConfirm();
  const byId = useMemo(() => new Map(data.equipment.map((e) => [e.id, e])), [data.equipment]);
  const all = useMemo(
    () => upgradesInScope(data, scope).filter((u) => matches(query, u.name, u.detail, u.notes, byId.get(u.equipmentId)?.name)),
    [data, scope, query, byId],
  );
  const open = all.filter((u) => !u.done).sort((a, b) => comparePriority(a.priority, b.priority) || upgradeCost(b, byId) - upgradeCost(a, byId));
  const done = all.filter((u) => u.done).sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''));
  const hasOwned = ownedOf(data.equipment).some((e) => scope === 'all' || e.projectId === scope);

  const remove = async (u: Upgrade) => {
    if (!(await confirm({ title: 'Eliminar meta de upgrade', message: `¿Eliminar la meta “${u.name}”?`, confirmLabel: 'Eliminar', danger: true }))) return;
    try {
      await api.remove('upgrades', u.id);
      await refresh();
      toast.success('Meta eliminada');
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    }
  };

  const undo = async (u: Upgrade) => {
    const ok = await confirm({
      title: 'Deshacer upgrade',
      message: `Se elimina “${u.name}” de tu equipamiento y vuelve a estar activo el equipo anterior. La meta queda pendiente.`,
      confirmLabel: 'Deshacer',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.undoUpgrade(u.id);
      await refresh();
      toast.success('Upgrade deshecho');
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    }
  };

  if (all.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={Rocket}
          title={query ? 'Sin resultados' : 'Planeá las mejoras de tu equipo'}
          description={
            query
              ? undefined
              : hasOwned
                ? 'Elegí un equipo que ya tenés y anotá por cuál te gustaría reemplazarlo, con su precio estimado. Así sabés cuánto necesitás para cada mejora.'
                : 'Primero marcá como conseguido algún equipo. Después vas a poder ponerle una meta de upgrade.'
          }
          action={
            !query && hasOwned ? (
              <Button variant="primary" icon={Rocket} onClick={onNew}>
                Nueva meta de upgrade
              </Button>
            ) : undefined
          }
        />
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {open.length > 0 && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {open.map((u) => {
            const current = byId.get(u.equipmentId);
            const cost = upgradeCost(u, byId);
            const currentValue = current ? lineTotal(current) : 0;
            return (
              <Card
                key={u.id}
                data-row-id={u.id}
                className={cn('group cursor-pointer p-4 transition-[border-color,transform] duration-200 hover:-translate-y-px hover:border-line-strong', highlight === u.id && 'animate-highlight')}
                onClick={() => onEdit(u)}
              >
                <div className="flex items-start gap-3">
                  <CategoryIcon category={current ? categoryById.get(current.categoryId) : null} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs text-fg-3">
                      <span className="truncate">{current?.name ?? 'Equipo'}</span>
                      <ArrowRight size={12} className="shrink-0" />
                    </div>
                    <div className="truncate text-[15px] font-semibold tracking-tight text-fg">{u.name}</div>
                    {u.detail && <div className="truncate text-xs text-fg-3">{u.detail}</div>}
                  </div>
                  <div onClick={(e) => e.stopPropagation()}>
                    <ActionMenu
                      items={[
                        { label: 'Editar', icon: Pencil, onClick: () => onEdit(u) },
                        { label: 'Abrir link', icon: ExternalLink, onClick: () => window.open(u.url, '_blank', 'noopener'), hidden: !u.url },
                        { label: 'Eliminar', icon: Trash2, onClick: () => void remove(u), danger: true, separatorBefore: true },
                      ]}
                    />
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <PriorityBadge priority={u.priority} />
                    {currentValue > 0 && cost > 0 && (
                      <span className="tabular text-xs text-fg-3">
                        {cost >= currentValue ? '+' : ''}
                        {ars(cost - currentValue)} vs. actual
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="tabular text-base font-semibold text-fg">{cost > 0 ? ars(cost) : 'Sin precio'}</span>
                    <Button
                      size="sm"
                      variant="primary"
                      icon={Check}
                      onClick={(e) => {
                        e.stopPropagation();
                        onComplete(u);
                      }}
                    >
                      Completar
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {done.length > 0 && (
        <div>
          <h3 className="mb-2 px-1 text-xs font-medium tracking-wide text-fg-3 uppercase">Upgrades completados</h3>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-line">
              {done.map((u) => {
                const before = byId.get(u.equipmentId);
                const after = u.resultEquipmentId ? byId.get(u.resultEquipmentId) : undefined;
                return (
                  <li key={u.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink">
                      <Check size={14} strokeWidth={3} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-1.5 text-sm">
                        <span className="truncate text-fg-3 line-through decoration-fg-3/50">{before?.name ?? 'Equipo anterior'}</span>
                        <ArrowRight size={13} className="shrink-0 text-fg-3" />
                        <span className="truncate font-medium text-fg">{after?.name ?? u.name}</span>
                      </div>
                      <div className="text-xs text-fg-3">Completado el {formatDate(u.doneAt)}</div>
                    </div>
                    <span className="tabular hidden text-sm text-fg-2 sm:block">{after ? ars(lineTotal(after)) : ''}</span>
                    <ActionMenu items={[{ label: 'Deshacer upgrade', icon: Undo2, onClick: () => void undo(u), danger: true }]} />
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      )}
    </div>
  );
}
