import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, Input, MoneyInput, Select, Switch, Textarea, useFormState } from '../ui/Field.tsx';
import { useToast } from '../ui/Toast.tsx';
import { CategoryField, ProjectField, SupplierField, TotalHint, formGrid } from './common.tsx';
import { useData } from '../../store/DataProvider.tsx';
import { api, photoUrl } from '../../lib/api.ts';
import { ars, formatMoneyInput, parseIntSafe, parseMoney, todayISO } from '../../lib/format.ts';
import { imageFileToDataUrl } from '../../lib/image.ts';
import { handleSubmitError, validate } from '../../lib/validation.ts';
import { CONDITIONS, CONDITION_LABELS, itemInput, type Condition, type InventoryItem } from '../../../shared/schemas.ts';

export function ItemForm({
  open,
  onClose,
  item,
  defaults,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  item?: InventoryItem | null;
  defaults?: { categoryId?: string };
  onSaved?: (id: string) => void;
}) {
  const { data, defaultProjectId, supplierById, refresh, ensureSupplier } = useData();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const initial = () => ({
    projectId: item?.projectId ?? defaultProjectId,
    categoryId: item?.categoryId ?? defaults?.categoryId ?? '',
    name: item?.name ?? '',
    brand: item?.brand ?? '',
    model: item?.model ?? '',
    quantity: String(item?.quantity ?? 1),
    unitPrice: item ? formatMoneyInput(item.unitPrice) : '',
    acquiredAt: item ? (item.acquiredAt ?? '') : todayISO(),
    condition: (item?.condition ?? 'nuevo') as Condition,
    location: item?.location ?? '',
    supplier: item?.supplierId ? (supplierById.get(item.supplierId)?.name ?? '') : '',
    notes: item?.notes ?? '',
    countsAsPurchase: item?.countsAsPurchase ?? true,
    /** undefined = sin cambios · null = quitar · string = nueva */
    photo: undefined as string | null | undefined,
  });
  const { values, set, setValues, errors, setErrors } = useFormState(initial());

  useEffect(() => {
    if (open) {
      setValues(initial());
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item?.id]);

  const qty = parseIntSafe(values.quantity);
  const price = parseMoney(values.unitPrice);
  const total = Number.isFinite(qty) && Number.isFinite(price) ? qty * price : 0;

  const preview =
    values.photo === undefined ? (item?.hasPhoto ? photoUrl(item.id, item.updatedAt) : null) : values.photo;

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
      brand: values.brand,
      model: values.model,
      quantity: qty,
      unitPrice: price,
      acquiredAt: values.acquiredAt || null,
      condition: values.condition,
      location: values.location,
      notes: values.notes,
      supplierId: null,
      countsAsPurchase: values.countsAsPurchase,
      ...(values.photo !== undefined ? { photo: values.photo } : {}),
    };
    const result = validate(itemInput, payload);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setSaving(true);
    try {
      const supplierId = await ensureSupplier(values.supplier);
      const body = { ...payload, supplierId };
      const saved = item ? await api.update('items', item.id, body) : await api.create('items', body);
      await refresh();
      toast.success(item ? 'Equipo actualizado' : 'Equipo agregado a tu inventario');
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
      title={item ? 'Editar equipo' : 'Agregar equipo'}
      description="Registrá un equipo que ya tenés en tu instalación."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" form="item-form" loading={saving}>
            {item ? 'Guardar cambios' : 'Agregar equipo'}
          </Button>
        </>
      }
    >
      <form id="item-form" onSubmit={submit} noValidate className="space-y-4">
        <Field label="Nombre" required error={errors.name} htmlFor="f-name">
          <Input id="f-name" value={values.name} invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} placeholder="Ej.: Panel LED Quantum Board 240W" />
        </Field>
        <div className={formGrid}>
          <CategoryField value={values.categoryId} onChange={(v) => set('categoryId', v)} error={errors.categoryId} />
          <ProjectField value={values.projectId} onChange={(v) => set('projectId', v)} error={errors.projectId} />
          <Field label="Marca" error={errors.brand} htmlFor="f-brand">
            <Input id="f-brand" value={values.brand} onChange={(e) => set('brand', e.target.value)} />
          </Field>
          <Field label="Modelo" error={errors.model} htmlFor="f-model">
            <Input id="f-model" value={values.model} onChange={(e) => set('model', e.target.value)} />
          </Field>
          <Field label="Cantidad" required error={errors.quantity} htmlFor="f-qty">
            <Input id="f-qty" type="number" min={1} step={1} inputMode="numeric" value={values.quantity} invalid={!!errors.quantity} onChange={(e) => set('quantity', e.target.value)} />
          </Field>
          <Field label="Precio pagado (unitario)" required error={errors.unitPrice} htmlFor="f-price" hint="En pesos argentinos. Usá 0 si fue un regalo.">
            <MoneyInput id="f-price" value={values.unitPrice} invalid={!!errors.unitPrice} onChange={(v) => set('unitPrice', v)} />
          </Field>
          <Field label="Fecha de adquisición" error={errors.acquiredAt} htmlFor="f-date">
            <Input id="f-date" type="date" value={values.acquiredAt} invalid={!!errors.acquiredAt} onChange={(e) => set('acquiredAt', e.target.value)} />
          </Field>
          <Field label="Estado" required error={errors.condition} htmlFor="f-condition">
            <Select id="f-condition" value={values.condition} onChange={(e) => set('condition', e.target.value as Condition)}>
              {CONDITIONS.map((c) => (
                <option key={c} value={c}>
                  {CONDITION_LABELS[c]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Ubicación" error={errors.location} htmlFor="f-location">
            <Input id="f-location" value={values.location} onChange={(e) => set('location', e.target.value)} placeholder="Ej.: Carpa 120x120, estante" list="locations" />
            <datalist id="locations">
              {[...new Set(data.items.map((i) => i.location).filter(Boolean))].map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
          </Field>
          <SupplierField value={values.supplier} onChange={(v) => set('supplier', v)} error={errors.supplierId} label="Proveedor" />
        </div>

        <TotalHint label="Valor total" value={ars(total)} />

        <Field label="Fotografía (opcional)" error={errors.photo}>
          <div className="flex items-center gap-3">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-surface-2">
              {preview ? <img src={preview} alt="Vista previa" className="h-full w-full object-cover" /> : <ImagePlus size={20} className="text-fg-3" />}
            </div>
            <div className="flex flex-wrap gap-2">
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} aria-label="Elegir foto" />
              <Button size="sm" icon={ImagePlus} onClick={() => fileRef.current?.click()}>
                {preview ? 'Cambiar foto' : 'Subir foto'}
              </Button>
              {preview && (
                <Button size="sm" variant="ghost" icon={Trash2} onClick={() => set('photo', null)}>
                  Quitar
                </Button>
              )}
            </div>
          </div>
        </Field>

        <Field label="Observaciones" error={errors.notes} htmlFor="f-notes">
          <Textarea id="f-notes" value={values.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Garantía, consumo, detalles de instalación…" />
        </Field>

        <Switch
          checked={values.countsAsPurchase}
          onChange={(v) => set('countsAsPurchase', v)}
          label="Contabilizar como compra"
          description="Suma al dinero invertido y aparece en el historial de compras."
        />
      </form>
    </Modal>
  );
}
