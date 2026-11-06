import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, ChevronDown, CircleDashed, ImagePlus, LineChart, Rocket, Trash2 } from 'lucide-react';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, Input, MoneyInput, Switch, Textarea, useFormState } from '../ui/Field.tsx';
import { useToast } from '../ui/Toast.tsx';
import { PRIORITY_COLORS } from '../ui/Badge.tsx';
import { CategoryField, ChoiceChips, ProjectField, SupplierField, TotalHint, formGrid } from './common.tsx';
import { useData } from '../../store/DataProvider.tsx';
import { api, photoUrl } from '../../lib/api.ts';
import { ars, formatMoneyInput, parseIntSafe, parseMoney, todayISO } from '../../lib/format.ts';
import { imageFileToDataUrl } from '../../lib/image.ts';
import { cn } from '../../lib/cn.ts';
import { handleSubmitError, validate } from '../../lib/validation.ts';
import { PRIORITIES, PRIORITY_LABELS, equipmentInput, type Equipment, type Priority } from '../../../shared/schemas.ts';

/** Precio opcional: vacío = 0. */
const optionalMoney = (v: string) => (v.trim() === '' ? 0 : parseMoney(v));

export function EquipmentForm({
  open,
  onClose,
  equipment,
  defaults,
  onSaved,
  onPrices,
  onUpgrade,
}: {
  open: boolean;
  onClose: () => void;
  equipment?: Equipment | null;
  defaults?: { categoryId?: string; owned?: boolean };
  onSaved?: (id: string) => void;
  onPrices?: (e: Equipment) => void;
  onUpgrade?: (e: Equipment) => void;
}) {
  const { data, defaultProjectId, supplierById, refresh, ensureSupplier } = useData();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const initial = () => ({
    owned: equipment?.owned ?? defaults?.owned ?? false,
    projectId: equipment?.projectId ?? defaultProjectId,
    categoryId: equipment?.categoryId ?? defaults?.categoryId ?? '',
    name: equipment?.name ?? '',
    detail: equipment?.detail ?? '',
    quantity: String(equipment?.quantity ?? 1),
    price: equipment && equipment.price > 0 ? formatMoneyInput(equipment.price) : '',
    priority: (equipment?.priority ?? 'media') as Priority,
    acquiredAt: equipment?.acquiredAt ?? '',
    supplier: equipment?.supplierId ? (supplierById.get(equipment.supplierId)?.name ?? '') : '',
    url: equipment?.url ?? '',
    notes: equipment?.notes ?? '',
    countsAsPurchase: equipment?.countsAsPurchase ?? true,
    photo: undefined as string | null | undefined,
  });
  const { values, set, setValues, errors, setErrors } = useFormState(initial());

  useEffect(() => {
    if (open) {
      const v = initial();
      setValues(v);
      setErrors({});
      setMoreOpen(Boolean(v.detail || v.supplier || v.url || v.notes || equipment?.hasPhoto));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, equipment?.id]);

  const qty = parseIntSafe(values.quantity);
  const price = optionalMoney(values.price);
  const total = Number.isFinite(qty) && Number.isFinite(price) ? qty * price : 0;
  const preview = values.photo === undefined ? (equipment?.hasPhoto ? photoUrl(equipment.id, equipment.updatedAt) : null) : values.photo;
  const multipleProjects = data.projects.length > 1;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      set('photo', await imageFileToDataUrl(file));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo cargar la imagen');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      projectId: values.projectId,
      categoryId: values.categoryId,
      name: values.name,
      detail: values.detail,
      quantity: qty,
      price,
      owned: values.owned,
      priority: values.priority,
      acquiredAt: values.owned ? values.acquiredAt || (equipment?.owned ? null : todayISO()) : null,
      supplierId: null,
      url: values.url.trim(),
      notes: values.notes,
      countsAsPurchase: values.countsAsPurchase,
      ...(values.photo !== undefined ? { photo: values.photo } : {}),
    };
    const result = validate(equipmentInput, payload);
    if (!result.ok) {
      setErrors(result.errors);
      if (['detail', 'url', 'notes', 'photo', 'acquiredAt'].some((k) => result.errors[k])) setMoreOpen(true);
      return;
    }
    setSaving(true);
    try {
      const supplierId = await ensureSupplier(values.supplier);
      const body = { ...payload, supplierId };
      const saved = equipment ? await api.update('equipment', equipment.id, body) : await api.create('equipment', body);
      await refresh();
      toast.success(equipment ? 'Cambios guardados' : values.owned ? 'Agregado a lo que tenés' : 'Agregado a lo que te falta');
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
      title={equipment ? 'Editar equipo' : 'Agregar equipo'}
      footer={
        <>
          {equipment && (onPrices || onUpgrade) && (
            <div className="mr-auto flex gap-1">
              {onPrices && !equipment.owned && (
                <Button variant="ghost" size="sm" icon={LineChart} onClick={() => onPrices(equipment)}>
                  Precios
                </Button>
              )}
              {onUpgrade && equipment.owned && !equipment.retired && (
                <Button variant="ghost" size="sm" icon={Rocket} onClick={() => onUpgrade(equipment)}>
                  Meta de upgrade
                </Button>
              )}
            </div>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" form="equipment-form" loading={saving}>
            {equipment ? 'Guardar' : 'Agregar'}
          </Button>
        </>
      }
    >
      <form id="equipment-form" onSubmit={submit} noValidate className="space-y-4">
        {/* ¿Lo tengo o me falta? */}
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Estado">
          {[
            { value: false, label: 'Me falta', hint: 'Lo tengo que conseguir', icon: CircleDashed },
            { value: true, label: 'Ya lo tengo', hint: 'Forma parte del equipo', icon: Check },
          ].map((o) => {
            const active = values.owned === o.value;
            return (
              <button
                key={o.label}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => set('owned', o.value)}
                className={cn(
                  'flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-all',
                  active ? 'border-accent bg-accent-soft ring-3 ring-accent-soft' : 'border-line hover:border-line-strong',
                )}
              >
                <span
                  className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
                    active ? (o.value ? 'bg-accent text-accent-ink' : 'bg-surface-3 text-fg') : 'bg-surface-2 text-fg-3',
                  )}
                >
                  <o.icon size={14} strokeWidth={o.value ? 3 : 2} />
                </span>
                <span>
                  <span className="block text-sm font-medium text-fg">{o.label}</span>
                  <span className="block text-xs text-fg-3">{o.hint}</span>
                </span>
              </button>
            );
          })}
        </div>

        <Field label="Nombre" required error={errors.name} htmlFor="f-name">
          <Input id="f-name" value={values.name} invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} placeholder='Ej.: Panel LED 240W, Extractor 6", Medidor de pH' />
        </Field>

        <div className={formGrid}>
          <div className={multipleProjects ? '' : 'sm:col-span-2'}>
            <CategoryField value={values.categoryId} onChange={(v) => set('categoryId', v)} error={errors.categoryId} />
          </div>
          {multipleProjects && <ProjectField value={values.projectId} onChange={(v) => set('projectId', v)} error={errors.projectId} />}
          <Field label="Cantidad" required error={errors.quantity} htmlFor="f-qty">
            <Input id="f-qty" type="number" min={1} step={1} inputMode="numeric" value={values.quantity} invalid={!!errors.quantity} onChange={(e) => set('quantity', e.target.value)} />
          </Field>
          <Field
            label={values.owned ? 'Precio pagado (unitario)' : 'Precio estimado (unitario)'}
            error={errors.price}
            htmlFor="f-price"
            hint="Opcional. Lo podés completar después."
          >
            <MoneyInput id="f-price" value={values.price} invalid={!!errors.price} onChange={(v) => set('price', v)} />
          </Field>
        </div>

        {!values.owned && (
          <Field label="Prioridad">
            <ChoiceChips
              value={values.priority}
              onChange={(v) => set('priority', v)}
              options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p], color: PRIORITY_COLORS[p] }))}
              label="Prioridad"
            />
          </Field>
        )}

        {total > 0 && <TotalHint label={values.owned ? 'Total pagado' : 'Total estimado'} value={ars(total)} />}

        {/* Más detalles */}
        <div className="rounded-xl border border-line">
          <button
            type="button"
            onClick={() => setMoreOpen((o) => !o)}
            aria-expanded={moreOpen}
            className="flex w-full items-center justify-between px-3.5 py-2.5 text-sm text-fg-2 hover:text-fg"
          >
            Más detalles
            <span className="flex items-center gap-2 text-xs text-fg-3">
              Marca, tienda, link, foto, notas
              <ChevronDown size={15} className={cn('transition-transform', moreOpen && 'rotate-180')} />
            </span>
          </button>
          {moreOpen && (
            <div className="animate-fade-in space-y-4 border-t border-line p-3.5">
              <div className={formGrid}>
                <Field label="Marca / modelo" error={errors.detail} htmlFor="f-detail">
                  <Input id="f-detail" value={values.detail} onChange={(e) => set('detail', e.target.value)} placeholder="Ej.: Samsung LM301H" />
                </Field>
                <SupplierField value={values.supplier} onChange={(v) => set('supplier', v)} error={errors.supplierId} />
                <Field label="Link de compra" error={errors.url} htmlFor="f-url">
                  <Input id="f-url" type="url" inputMode="url" value={values.url} invalid={!!errors.url} onChange={(e) => set('url', e.target.value)} placeholder="https://…" />
                </Field>
                {values.owned && (
                  <Field label="Lo conseguí el" error={errors.acquiredAt} htmlFor="f-date">
                    <Input id="f-date" type="date" value={values.acquiredAt} invalid={!!errors.acquiredAt} onChange={(e) => set('acquiredAt', e.target.value)} />
                  </Field>
                )}
              </div>

              <Field label="Foto" error={errors.photo}>
                <div className="flex items-center gap-3">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-surface-2">
                    {preview ? <img src={preview} alt="Vista previa" className="h-full w-full object-cover" /> : <ImagePlus size={18} className="text-fg-3" />}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} aria-label="Elegir foto" />
                    <Button size="sm" icon={ImagePlus} onClick={() => fileRef.current?.click()}>
                      {preview ? 'Cambiar' : 'Subir foto'}
                    </Button>
                    {preview && (
                      <Button size="sm" variant="ghost" icon={Trash2} onClick={() => set('photo', null)}>
                        Quitar
                      </Button>
                    )}
                  </div>
                </div>
              </Field>

              <Field label="Notas" error={errors.notes} htmlFor="f-notes">
                <Textarea id="f-notes" value={values.notes} onChange={(e) => set('notes', e.target.value)} className="min-h-[64px]" />
              </Field>

              {values.owned && (
                <Switch
                  checked={values.countsAsPurchase}
                  onChange={(v) => set('countsAsPurchase', v)}
                  label="Sumar a lo invertido"
                  description="Desactivalo si fue un regalo o no querés contarlo como gasto."
                />
              )}
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}

/** Diálogo corto para ajustar el precio pagado al marcar algo como conseguido. */
export function PaidPriceDialog({ equipment, onClose }: { equipment: Equipment | null; onClose: () => void }) {
  const { refresh } = useData();
  const toast = useToast();
  const [value, setValue] = useState('');
  const [date, setDate] = useState(todayISO());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (equipment) {
      setValue(equipment.price > 0 ? formatMoneyInput(equipment.price) : '');
      setDate(equipment.acquiredAt ?? todayISO());
      setError(null);
    }
  }, [equipment]);

  if (!equipment) return null;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const price = optionalMoney(value);
    if (!Number.isFinite(price) || price < 0) {
      setError('Ingresá un importe válido');
      return;
    }
    setSaving(true);
    try {
      await api.update('equipment', equipment.id, { price, acquiredAt: date || null });
      await refresh();
      toast.success('Precio actualizado');
      onClose();
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="¿Cuánto pagaste?"
      description={equipment.name}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" form="paid-form" loading={saving}>
            Guardar
          </Button>
        </>
      }
    >
      <form id="paid-form" onSubmit={save} noValidate className="space-y-4">
        <Field label={`Precio pagado (unitario${equipment.quantity > 1 ? ` · ${equipment.quantity} unidades` : ''})`} error={error ?? undefined} htmlFor="pp-price">
          <MoneyInput id="pp-price" value={value} invalid={!!error} onChange={(v) => { setValue(v); setError(null); }} />
        </Field>
        <Field label="Fecha" htmlFor="pp-date">
          <Input id="pp-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}
