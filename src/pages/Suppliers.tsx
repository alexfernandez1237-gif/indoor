import { useMemo, useState } from 'react';
import { Download, Globe, Mail, Pencil, Phone, Plus, Store, Trash2 } from 'lucide-react';
import { useData } from '../store/DataProvider.tsx';
import { Card } from '../components/ui/Card.tsx';
import { Button } from '../components/ui/Button.tsx';
import { EmptyState, PageHeader, SearchInput, Toolbar, td, th } from '../components/ui/Layout.tsx';
import { ActionMenu } from '../components/ui/Menu.tsx';
import { useConfirm } from '../components/ui/Confirm.tsx';
import { useToast } from '../components/ui/Toast.tsx';
import { SupplierForm } from '../components/forms/SimpleForms.tsx';
import { api } from '../lib/api.ts';
import { ars, matches } from '../lib/format.ts';
import { cn } from '../lib/cn.ts';
import { exportSuppliers } from '../lib/exports.ts';
import { useHighlight, useOpenParam } from '../lib/hooks.ts';
import { handleSubmitError } from '../lib/validation.ts';
import { buildHistory, pendingTotal, sum } from '../../shared/calc.ts';
import type { Supplier } from '../../shared/schemas.ts';

function hostname(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function Suppliers() {
  const { data, refresh, loading } = useData();
  const toast = useToast();
  const confirm = useConfirm();
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [creating, setCreating] = useState(false);
  const [highlight, setHighlight] = useHighlight();

  useOpenParam((id) => {
    const s = data.suppliers.find((x) => x.id === id);
    if (s) {
      setHighlight(id);
      setEditing(s);
    }
  }, !loading);

  const rows = useMemo(() => {
    const history = buildHistory(data.items, data.expenses);
    return data.suppliers
      .filter((s) => matches(query, s.name, s.website, s.phone, s.email, s.address, s.notes))
      .map((s) => {
        const purchases = history.filter((h) => h.supplierId === s.id);
        const pending = data.pending.filter((p) => p.supplierId === s.id && p.status === 'pendiente');
        return {
          supplier: s,
          purchases: purchases.length,
          spent: sum(purchases.map((h) => h.amount)),
          pending: pending.length,
          pendingCost: sum(pending.map(pendingTotal)),
        };
      })
      .sort((a, b) => b.spent - a.spent || a.supplier.name.localeCompare(b.supplier.name, 'es'));
  }, [data, query]);

  const remove = async (s: Supplier) => {
    const ok = await confirm({
      title: 'Eliminar proveedor',
      message: (
        <>
          ¿Eliminar <strong className="text-fg">{s.name}</strong>? Los equipos y pendientes asociados se conservan, pero quedan sin proveedor.
        </>
      ),
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.remove('suppliers', s.id);
      await refresh();
      toast.success('Proveedor eliminado');
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    }
  };

  const contact = (s: Supplier) => (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-2" onClick={(e) => e.stopPropagation()}>
      {s.website && (
        <a href={s.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-accent">
          <Globe size={12} /> {hostname(s.website)}
        </a>
      )}
      {s.phone && (
        <a href={`tel:${s.phone}`} className="inline-flex items-center gap-1 hover:text-accent">
          <Phone size={12} /> {s.phone}
        </a>
      )}
      {s.email && (
        <a href={`mailto:${s.email}`} className="inline-flex items-center gap-1 hover:text-accent">
          <Mail size={12} /> {s.email}
        </a>
      )}
      {!s.website && !s.phone && !s.email && <span className="text-fg-3">Sin datos de contacto</span>}
    </div>
  );

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Proveedores"
        description="Tiendas y proveedores donde comprás o cotizás equipamiento."
        actions={
          <>
            <Button icon={Download} onClick={() => exportSuppliers(rows.map((r) => r.supplier))} disabled={rows.length === 0}>
              Exportar CSV
            </Button>
            <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
              Nuevo proveedor
            </Button>
          </>
        }
      />
      <Toolbar>
        <SearchInput value={query} onChange={setQuery} placeholder="Buscar proveedor…" className="col-span-2 sm:w-72" />
      </Toolbar>
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState
            icon={Store}
            title={data.suppliers.length === 0 ? 'Sin proveedores todavía' : 'Sin resultados'}
            description={
              data.suppliers.length === 0
                ? 'Agregalos acá o escribí el nombre de una tienda nueva al cargar un equipo o pendiente: se registra automáticamente.'
                : undefined
            }
            action={
              data.suppliers.length === 0 ? (
                <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
                  Nuevo proveedor
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-line bg-surface-2/50">
                <tr>
                  <th className={th}>Proveedor</th>
                  <th className={cn(th, 'text-right')}>Compras</th>
                  <th className={cn(th, 'text-right')}>Total comprado</th>
                  <th className={cn(th, 'hidden text-right sm:table-cell')}>Pendientes</th>
                  <th className={th}>
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map(({ supplier: s, purchases, spent, pending, pendingCost }) => (
                  <tr
                    key={s.id}
                    data-row-id={s.id}
                    onClick={() => setEditing(s)}
                    className={cn('cursor-pointer transition-colors hover:bg-surface-2/60', highlight === s.id && 'animate-highlight')}
                  >
                    <td className={td}>
                      <div className="font-medium text-fg">{s.name}</div>
                      <div className="mt-1">{contact(s)}</div>
                    </td>
                    <td className={cn(td, 'tabular text-right text-fg-2')}>{purchases}</td>
                    <td className={cn(td, 'tabular text-right font-medium')}>{ars(spent)}</td>
                    <td className={cn(td, 'tabular hidden text-right text-fg-2 sm:table-cell')}>
                      {pending > 0 ? `${pending} · ${ars(pendingCost)}` : '—'}
                    </td>
                    <td className={cn(td, 'w-10')} onClick={(e) => e.stopPropagation()}>
                      <ActionMenu
                        items={[
                          { label: 'Editar', icon: Pencil, onClick: () => setEditing(s) },
                          { label: 'Eliminar', icon: Trash2, onClick: () => void remove(s), danger: true, separatorBefore: true },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <SupplierForm
        open={creating || editing !== null}
        supplier={editing}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
      />
    </div>
  );
}
