import { useEffect, useState, type FormEvent } from 'react';
import { ShoppingBag } from 'lucide-react';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, Input, MoneyInput, Select, Switch, Textarea, useFormState } from '../ui/Field.tsx';
import { useToast } from '../ui/Toast.tsx';
import { SupplierField, formGrid } from './common.tsx';
import { useData } from '../../store/DataProvider.tsx';
import { api } from '../../lib/api.ts';
import { ars, formatMoneyInput, parseIntSafe, parseMoney, pct, todayISO } from '../../lib/format.ts';
import { handleSubmitError, validate } from '../../lib/validation.ts';
import { cn } from '../../lib/cn.ts';
import { CONDITIONS, CONDITION_LABELS, purchaseInput, type Condition, type PendingItem } from '../../../shared/schemas.ts';

/** Marca un pendiente como comprado: registra el precio real y lo transfiere al inventario. */
export function PurchaseDialog({ pending, onClose }: { pending: PendingItem | null; onClose: () => void }) {
  const { supplierById, refresh, ensureSupplier } = useData();
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  const initial = () => ({
    unitPrice: pending ? formatMoneyInput(pending.estimatedUnitPrice) : '',
    quantity: String(pending?.quantity ?? 1),
    date: todayISO(),
    supplier: pending?.supplierId ? (supplierById.get(pending.supplierId)?.name ?? '') : '',
    brand: '',
    model: '',
    condition: 'nuevo' as Condition,
    location: '',
    notes: '',
    keepRemaining: true,
  });
  const { values, set, setValues, errors, setErrors } = useFormState(initial());

  useEffect(() => {
    if (pending) {
      setValues(initial());
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending?.id]);

  if (!pending) return null;

  const qty = parseIntSafe(values.quantity);
  const price = parseMoney(values.unitPrice);
  const total = Number.isFinite(qty) && Number.isFinite(price) ? qty * price : 0;
  const diff = Number.isFinite(price) ? price - pending.estimatedUnitPrice : 0;
  const remaining = Number.isFinite(qty) ? pending.quantity - qty : 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      unitPrice: price,
      quantity: qty,
      date: values.date,
      supplierId: null,
      condition: values.condition,
      location: values.location,
      brand: values.brand,
      model: values.model,
      notes: values.notes,
      keepRemaining: values.keepRemaining,
    };
    const result = validate(purchaseInput, payload);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    if (qty > pending.quantity) {
      setErrors({ quantity: `No puede superar la cantidad necesaria (${pending.quantity})` });
      return;
    }
    setSaving(true);
    try {
      const supplierId = await ensureSupplier(values.supplier);
      const res = await api.purchase(pending.id, { ...payload, supplierId });
      await refresh();
      toast.success(
        res.remainder
          ? `Compra registrada. Quedan ${remaining} unidades pendientes.`
          : 'Compra registrada y agregada a Mi equipamiento',
      );
      onClose();
    } catch (err) {
      handleSubmitError(err, setErrors, toast.error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="Marcar como comprado"
      description={pending.name}
      icon={
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-soft text-accent">
          <ShoppingBag size={15} />
        </span>
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" form="purchase-form" loading={saving}>
            Registrar compra
          </Button>
        </>
      }
    >
      <form id="purchase-form" onSubmit={submit} noValidate className="space-y-4">
        <div className="grid grid-cols-3 gap-2 rounded-lg border border-line bg-surface-2 p-3 text-xs">
          <div>
            <div className="text-fg-3">Estimado unitario</div>
            <div className="tabular mt-0.5 text-sm text-fg">{ars(pending.estimatedUnitPrice)}</div>
          </div>
          <div>
            <div className="text-fg-3">Cantidad necesaria</div>
            <div className="tabular mt-0.5 text-sm text-fg">{pending.quantity}</div>
          </div>
          <div>
            <div className="text-fg-3">Total real</div>
            <div className="tabular mt-0.5 text-sm font-semibold text-fg">{ars(total)}</div>
          </div>
        </div>

        <div className={formGrid}>
          <Field
            label="Precio real unitario"
            required
            error={errors.unitPrice}
            htmlFor="b-price"
            hint={
              Number.isFinite(price) && diff !== 0 && pending.estimatedUnitPrice > 0 ? (
                <span className={cn(diff > 0 ? 'text-danger' : 'text-accent')}>
                  {diff > 0 ? '+' : ''}
                  {ars(diff)} ({diff > 0 ? '+' : ''}
                  {pct(diff / pending.estimatedUnitPrice, true)}) vs. estimado
                </span>
              ) : undefined
            }
          >
            <MoneyInput id="b-price" value={values.unitPrice} invalid={!!errors.unitPrice} onChange={(v) => set('unitPrice', v)} />
          </Field>
          <Field label="Cantidad comprada" required error={errors.quantity} htmlFor="b-qty">
            <Input id="b-qty" type="number" min={1} max={pending.quantity} step={1} inputMode="numeric" value={values.quantity} invalid={!!errors.quantity} onChange={(e) => set('quantity', e.target.value)} />
          </Field>
          <Field label="Fecha de compra" required error={errors.date} htmlFor="b-date">
            <Input id="b-date" type="date" value={values.date} invalid={!!errors.date} onChange={(e) => set('date', e.target.value)} />
          </Field>
          <SupplierField value={values.supplier} onChange={(v) => set('supplier', v)} error={errors.supplierId} />
          <Field label="Marca" htmlFor="b-brand">
            <Input id="b-brand" value={values.brand} onChange={(e) => set('brand', e.target.value)} />
          </Field>
          <Field label="Modelo" htmlFor="b-model">
            <Input id="b-model" value={values.model} onChange={(e) => set('model', e.target.value)} />
          </Field>
          <Field label="Estado" htmlFor="b-condition">
            <Select id="b-condition" value={values.condition} onChange={(e) => set('condition', e.target.value as Condition)}>
              {CONDITIONS.map((c) => (
                <option key={c} value={c}>
                  {CONDITION_LABELS[c]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Ubicación" htmlFor="b-location">
            <Input id="b-location" value={values.location} onChange={(e) => set('location', e.target.value)} placeholder="¿Dónde lo vas a instalar?" />
          </Field>
        </div>

        <Field label="Notas" htmlFor="b-notes">
          <Textarea id="b-notes" value={values.notes} onChange={(e) => set('notes', e.target.value)} className="min-h-[64px]" />
        </Field>

        {remaining > 0 && (
          <Switch
            checked={values.keepRemaining}
            onChange={(v) => set('keepRemaining', v)}
            label={`Mantener ${remaining} ${remaining === 1 ? 'unidad restante' : 'unidades restantes'} como pendiente`}
            description="Se crea un nuevo pendiente con la cantidad que falta comprar."
          />
        )}

        <p className="text-xs text-fg-3">
          Al registrar la compra, el elemento se agrega automáticamente a <strong className="text-fg-2">Mi equipamiento</strong> y al historial de compras.
        </p>
      </form>
    </Modal>
  );
}
