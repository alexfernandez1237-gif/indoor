import { useEffect, useState, type FormEvent } from 'react';
import { Check, LineChart } from 'lucide-react';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, Input, MoneyInput, Select, Textarea, useFormState } from '../ui/Field.tsx';
import { StatusBadge } from '../ui/Badge.tsx';
import { useToast } from '../ui/Toast.tsx';
import { CategoryField, ProjectField, SupplierField, TotalHint, formGrid } from './common.tsx';
import { useData } from '../../store/DataProvider.tsx';
import { api } from '../../lib/api.ts';
import { ars, formatMoneyInput, parseIntSafe, parseMoney } from '../../lib/format.ts';
import { handleSubmitError, validate } from '../../lib/validation.ts';
import { PRIORITIES, PRIORITY_LABELS, pendingInput, type PendingItem, type PendingStatus, type Priority } from '../../../shared/schemas.ts';

export function PendingForm({
  open,
  onClose,
  pending,
  onSaved,
  onBuy,
  onPrices,
}: {
  open: boolean;
  onClose: () => void;
  pending?: PendingItem | null;
  onSaved?: (id: string) => void;
  onBuy?: (p: PendingItem) => void;
  onPrices?: (p: PendingItem) => void;
}) {
  const { defaultProjectId, supplierById, refresh, ensureSupplier } = useData();
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  const initial = () => ({
    projectId: pending?.projectId ?? defaultProjectId,
    categoryId: pending?.categoryId ?? '',
    name: pending?.name ?? '',
    description: pending?.description ?? '',
    quantity: String(pending?.quantity ?? 1),
    estimatedUnitPrice: pending ? formatMoneyInput(pending.estimatedUnitPrice) : '',
    priority: (pending?.priority ?? 'media') as Priority,
    status: (pending?.status ?? 'pendiente') as PendingStatus,
    supplier: pending?.supplierId ? (supplierById.get(pending.supplierId)?.name ?? '') : '',
    url: pending?.url ?? '',
    notes: pending?.notes ?? '',
  });
  const { values, set, setValues, errors, setErrors } = useFormState(initial());

  useEffect(() => {
    if (open) {
      setValues(initial());
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pending?.id]);

  const qty = parseIntSafe(values.quantity);
  const price = parseMoney(values.estimatedUnitPrice);
  const total = Number.isFinite(qty) && Number.isFinite(price) ? qty * price : 0;
  const isBought = pending?.status === 'comprado';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      projectId: values.projectId,
      categoryId: values.categoryId,
      name: values.name,
      description: values.description,
      quantity: qty,
      estimatedUnitPrice: price,
      priority: values.priority,
      status: values.status,
      supplierId: null,
      url: values.url.trim(),
      notes: values.notes,
    };
    const result = validate(pendingInput, payload);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setSaving(true);
    try {
      const supplierId = await ensureSupplier(values.supplier);
      const body = { ...payload, supplierId };
      const saved = pending ? await api.update('pending', pending.id, body) : await api.create('pending', body);
      await refresh();
      toast.success(pending ? 'Pendiente actualizado' : 'Agregado a la lista de compras');
      onSaved?.(saved.id);
      onClose();
    } catch (err) {
      handleSubmitError(err, setErrors, toast.error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={pending ? 'Editar pendiente' : 'Agregar a la lista de compras'}
      description="Algo que necesitás comprar para completar tu instalación."
      footer={
        <>
          {pending && (
            <div className="mr-auto flex gap-1">
              {onPrices && (
                <Button variant="ghost" size="sm" icon={LineChart} onClick={() => onPrices(pending)}>
                  <span className="hidden sm:inline">Historial de precios</span>
                  <span className="sm:hidden">Precios</span>
                </Button>
              )}
              {onBuy && pending.status === 'pendiente' && (
                <Button variant="ghost" size="sm" icon={Check} onClick={() => onBuy(pending)}>
                  Comprado
                </Button>
              )}
            </div>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" form="pending-form" loading={saving}>
            {pending ? 'Guardar cambios' : 'Agregar pendiente'}
          </Button>
        </>
      }
    >
      <form id="pending-form" onSubmit={submit} noValidate className="space-y-4">
        <Field label="Nombre del producto" required error={errors.name} htmlFor="p-name">
          <Input id="p-name" value={values.name} invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} placeholder='Ej.: Extractor en línea 6"' />
        </Field>
        <Field label="Descripción" error={errors.description} htmlFor="p-desc">
          <Textarea id="p-desc" value={values.description} onChange={(e) => set('description', e.target.value)} className="min-h-[64px]" placeholder="Especificaciones, medidas, alternativas…" />
        </Field>
        <div className={formGrid}>
          <CategoryField value={values.categoryId} onChange={(v) => set('categoryId', v)} error={errors.categoryId} />
          <ProjectField value={values.projectId} onChange={(v) => set('projectId', v)} error={errors.projectId} />
          <Field label="Cantidad necesaria" required error={errors.quantity} htmlFor="p-qty">
            <Input id="p-qty" type="number" min={1} step={1} inputMode="numeric" value={values.quantity} invalid={!!errors.quantity} onChange={(e) => set('quantity', e.target.value)} />
          </Field>
          <Field
            label="Precio estimado unitario"
            required
            error={errors.estimatedUnitPrice}
            htmlFor="p-price"
            hint={pending && !isBought ? 'Si lo cambiás, queda registrado en el historial de precios.' : undefined}
          >
            <MoneyInput id="p-price" value={values.estimatedUnitPrice} invalid={!!errors.estimatedUnitPrice} onChange={(v) => set('estimatedUnitPrice', v)} />
          </Field>
          <Field label="Prioridad" required error={errors.priority} htmlFor="p-priority">
            <Select id="p-priority" value={values.priority} onChange={(e) => set('priority', e.target.value as Priority)}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_LABELS[p]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Estado" error={errors.status} htmlFor="p-status" hint={isBought ? 'Para deshacer la compra usá “Revertir compra”.' : undefined}>
            {isBought ? (
              <div className="flex h-9 items-center">
                <StatusBadge status="comprado" />
              </div>
            ) : (
              <Select id="p-status" value={values.status} onChange={(e) => set('status', e.target.value as PendingStatus)}>
                <option value="pendiente">Pendiente</option>
                <option value="descartado">Descartado</option>
              </Select>
            )}
          </Field>
          <SupplierField value={values.supplier} onChange={(v) => set('supplier', v)} error={errors.supplierId} />
          <Field label="URL de compra" error={errors.url} htmlFor="p-url">
            <Input id="p-url" type="url" inputMode="url" value={values.url} invalid={!!errors.url} onChange={(e) => set('url', e.target.value)} placeholder="https://…" />
          </Field>
        </div>

        <TotalHint label="Precio total estimado" value={ars(total)} />

        <Field label="Notas" error={errors.notes} htmlFor="p-notes">
          <Textarea id="p-notes" value={values.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}
