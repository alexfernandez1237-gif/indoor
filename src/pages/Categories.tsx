import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useData } from '../store/DataProvider.tsx';
import { Card } from '../components/ui/Card.tsx';
import { Button } from '../components/ui/Button.tsx';
import { Tag } from '../components/ui/Badge.tsx';
import { PageHeader, td, th } from '../components/ui/Layout.tsx';
import { ActionMenu } from '../components/ui/Menu.tsx';
import { useConfirm } from '../components/ui/Confirm.tsx';
import { useToast } from '../components/ui/Toast.tsx';
import { CategoryForm } from '../components/forms/SimpleForms.tsx';
import { api } from '../lib/api.ts';
import { ars } from '../lib/format.ts';
import { categoryIcon } from '../lib/icons.ts';
import { cn } from '../lib/cn.ts';
import { handleSubmitError } from '../lib/validation.ts';
import { buildHistory, inScope, lineTotal, missingOf, ownedOf, sum } from '../../shared/calc.ts';
import type { Category } from '../../shared/schemas.ts';

export function Categories() {
  const { data, scope, refresh } = useData();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [editing, setEditing] = useState<Category | null>(null);
  const [creating, setCreating] = useState(false);

  const rows = useMemo(() => {
    const equipment = inScope(data.equipment, scope);
    const items = ownedOf(equipment);
    const pending = missingOf(equipment);
    const history = buildHistory(equipment, inScope(data.expenses, scope));
    return data.categories.map((c) => ({
      category: c,
      items: items.filter((i) => i.categoryId === c.id).length,
      pending: pending.filter((p) => p.categoryId === c.id).length,
      invested: sum(history.filter((h) => h.categoryId === c.id).map((h) => h.amount)),
      pendingCost: sum(pending.filter((p) => p.categoryId === c.id).map(lineTotal)),
    }));
  }, [data, scope]);

  const remove = async (c: Category, usage: number) => {
    const ok = await confirm({
      title: 'Eliminar categoría',
      message: (
        <>
          ¿Eliminar la categoría <strong className="text-fg">{c.name}</strong>?
          {usage > 0 && ` Sus ${usage} elementos pasarán a la categoría “Otros”.`}
        </>
      ),
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.remove('categories', c.id);
      await refresh();
      toast.success('Categoría eliminada');
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    }
  };

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Categorías"
        description="Categorías de equipamiento. Podés crear las tuyas además de las predeterminadas."
        actions={
          <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
            Nueva categoría
          </Button>
        }
      />
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-line bg-surface-2/50">
              <tr>
                <th className={th}>Categoría</th>
                <th className={cn(th, 'text-right')}>Lo tengo</th>
                <th className={cn(th, 'text-right')}>Me falta</th>
                <th className={cn(th, 'hidden text-right sm:table-cell')}>Invertido</th>
                <th className={cn(th, 'hidden text-right sm:table-cell')}>Falta comprar</th>
                <th className={th}>
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map(({ category: c, items, pending, invested, pendingCost }) => {
                const Icon = categoryIcon(c.icon);
                return (
                  <tr key={c.id} onClick={() => navigate(`/equipamiento?categoria=${c.id}`)} className="cursor-pointer transition-colors hover:bg-surface-2/60">
                    <td className={td}>
                      <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-2">
                          <Icon size={15} style={{ color: c.color }} />
                        </span>
                        <span className="truncate font-medium text-fg">{c.name}</span>
                        {!c.isDefault && <Tag>Personalizada</Tag>}
                      </div>
                    </td>
                    <td className={cn(td, 'tabular text-right text-fg-2')}>{items}</td>
                    <td className={cn(td, 'tabular text-right text-fg-2')}>{pending}</td>
                    <td className={cn(td, 'tabular hidden text-right sm:table-cell')}>{ars(invested)}</td>
                    <td className={cn(td, 'tabular hidden text-right text-fg-2 sm:table-cell')}>{ars(pendingCost)}</td>
                    <td className={cn(td, 'w-10')} onClick={(e) => e.stopPropagation()}>
                      <ActionMenu
                        items={[
                          { label: 'Editar', icon: Pencil, onClick: () => setEditing(c) },
                          { label: 'Eliminar', icon: Trash2, onClick: () => void remove(c, items + pending), danger: true, hidden: c.isDefault, separatorBefore: true },
                        ]}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="mt-3 text-xs text-fg-3">Las categorías predeterminadas se pueden renombrar pero no eliminar. Hacé clic en una categoría para ver su equipamiento.</p>

      <CategoryForm
        open={creating || editing !== null}
        category={editing}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
      />
    </div>
  );
}
