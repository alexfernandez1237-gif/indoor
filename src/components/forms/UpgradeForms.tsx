import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Rocket } from 'lucide-react';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, Input, MoneyInput, Select, Switch, Textarea, useFormState } from '../ui/Field.tsx';
import { useToast } from '../ui/Toast.tsx';
import { PRIORITY_COLORS } from '../ui/Badge.tsx';
import { ChoiceChips, SupplierField, TotalHint, formGrid } from './common.tsx';
import { useData } from '../../store/DataProvider.tsx';
import { api } from '../../lib/api.ts';
import { ars, formatMoneyInput, parseMoney, todayISO } from '../../lib/format.ts';
import { handleSubmitError, validate } from '../../lib/validation.ts';
import { ownedOf } from '../../../shared/calc.ts';
import { PRIORITIES, PRIORITY_LABELS, completeUpgradeInput, upgradeInput, type Priority, type Upgrade } from '../../../shared/schemas.ts';

const optionalMoney = (v: string) => (v.trim() === '' ? 0 : parseMoney(v));

/** Crear o editar una meta de upgrade. */
export function UpgradeForm({
  open,
  onClose,
  upgrade,
  equipmentId,
}: {
  open: boolean;
  onClose: () => void;
  upgrade?: Upgrade | null;
  equipmentId?: string | null;
}) {
  const { data, scope, supplierById, refresh, ensureSupplier } = useData();
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  const candidates = ownedOf(data.equipment).filter((e) => scope === 'all' || e.projectId === scope || e.id === equipmentId);
  const initial = () => ({
    equipmentId: upgrade?.equipmentId ?? equipmentId ?? '',
    name: upgrade?.name ?? '',
    detail: upgrade?.detail ?? '',
    price: upgrade && upgrade.price > 0 ? formatMoneyInput(upgrade.price) : '',
    priority: (upgrade?.priority ?? 'media') as Priority,
    supplier: upgrade?.supplierId ? (supplierById.get(upgrade.supplierId)?.name ?? '') : '',
    url: upgrade?.url ?? '',
    notes: upgrade?.notes ?? '',
  });
  const { values, set, setValues, errors, setErrors } = useFormState(initial());

  useEffect(() => {
    if (open) {
      setValues(initial());
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, upgrade?.id, equipmentId]);

  const current = data.equipment.find((e) => e.id === values.equipmentId);
  const price = optionalMoney(values.price);
  const qty = current?.quantity ?? 1;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      equipmentId: values.equipmentId,
      name: values.name,
      detail: values.detail,
      price,
      priority: values.priority,
      supplierId: null,
      url: values.url.trim(),
      notes: values.notes,
    };
    const result = validate(upgradeInput, payload);
    if (!result.ok) return setErrors(result.errors);
    setSaving(true);
    try {
      const supplierId = await ensureSupplier(values.supplier);
      const body = { ...payload, supplierId };
      if (upgrade) await api.update('upgrades', upgrade.id, body);
      else await api.create('upgrades', body);
      await refresh();
      toast.success(upgrade ? 'Meta de upgrade actualizada' : 'Meta de upgrade agregada');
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
      title={upgrade ? 'Editar meta de upgrade' : 'Nueva meta de upgrade'}
      description="¿Por qué equipo te gustaría reemplazar algo que ya tenés?"
      icon={
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--chart-4)_16%,transparent)] text-[var(--chart-4)]">
          <Rocket size={15} />
        </span>
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" form="upgrade-form" loading={saving}>
            {upgrade ? 'Guardar' : 'Agregar meta'}
          </Button>
        </>
      }
    >
      <form id="upgrade-form" onSubmit={submit} noValidate className="space-y-4">
        <Field label="Equipo actual" required error={errors.equipmentId} htmlFor="u-equipment">
          <Select
            id="u-equipment"
            value={values.equipmentId}
            invalid={!!errors.equipmentId}
            disabled={upgrade?.done}
            onChange={(e) => set('equipmentId', e.target.value)}
          >
            <option value="">Elegí un equipo que ya tengas</option>
            {candidates.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
                {e.detail ? ` · ${e.detail}` : ''}
              </option>
            ))}
          </Select>
        </Field>

        {current && (
          <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-sm">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] text-fg-3">Ahora</div>
              <div className="truncate text-fg">{current.name}</div>
            </div>
            <ArrowRight size={16} className="shrink-0 text-fg-3" />
            <div className="min-w-0 flex-1">
              <div className="text-[11px] text-fg-3">Meta</div>
              <div className="truncate font-medium text-fg">{values.name || '…'}</div>
            </div>
          </div>
        )}

        <Field label="Nuevo equipo" required error={errors.name} htmlFor="u-name">
          <Input id="u-name" value={values.name} invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} placeholder="Ej.: Panel LED 480W" />
        </Field>
        <div className={formGrid}>
          <Field label="Precio estimado (unitario)" error={errors.price} htmlFor="u-price" hint={qty > 1 ? `Se multiplica por ${qty} unidades` : 'Opcional'}>
            <MoneyInput id="u-price" value={values.price} invalid={!!errors.price} onChange={(v) => set('price', v)} />
          </Field>
          <Field label="Marca / modelo" error={errors.detail} htmlFor="u-detail">
            <Input id="u-detail" value={values.detail} onChange={(e) => set('detail', e.target.value)} />
          </Field>
          <SupplierField value={values.supplier} onChange={(v) => set('supplier', v)} error={errors.supplierId} />
          <Field label="Link" error={errors.url} htmlFor="u-url">
            <Input id="u-url" type="url" value={values.url} invalid={!!errors.url} onChange={(e) => set('url', e.target.value)} placeholder="https://…" />
          </Field>
        </div>
        <Field label="Prioridad">
          <ChoiceChips
            value={values.priority}
            onChange={(v) => set('priority', v)}
            options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p], color: PRIORITY_COLORS[p] }))}
            label="Prioridad"
          />
        </Field>
        {price > 0 && <TotalHint label="Costo del upgrade" value={ars(price * qty)} />}
        <Field label="Notas" error={errors.notes} htmlFor="u-notes">
          <Textarea id="u-notes" value={values.notes} onChange={(e) => set('notes', e.target.value)} className="min-h-[60px]" placeholder="¿Por qué lo querés mejorar?" />
        </Field>
      </form>
    </Modal>
  );
}

/** Completar un upgrade: registra lo que pagaste y reemplaza el equipo. */
export function CompleteUpgradeDialog({ upgrade, onClose }: { upgrade: Upgrade | null; onClose: () => void }) {
  const { data, refresh } = useData();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const { values, set, setValues, errors, setErrors } = useFormState({ price: '', date: todayISO(), replace: true });

  useEffect(() => {
    if (upgrade) {
      setValues({ price: upgrade.price > 0 ? formatMoneyInput(upgrade.price) : '', date: todayISO(), replace: true });
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upgrade?.id]);

  if (!upgrade) return null;
  const current = data.equipment.find((e) => e.id === upgrade.equipmentId);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const payload = { price: optionalMoney(values.price), date: values.date, replace: values.replace };
    const result = validate(completeUpgradeInput, payload);
    if (!result.ok) return setErrors(result.errors);
    setSaving(true);
    try {
      await api.completeUpgrade(upgrade.id, payload);
      await refresh();
      toast.success(`¡Upgrade completado! ${upgrade.name} ya es parte de tu equipo`);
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
      title="Completar upgrade"
      description={`${current?.name ?? 'Equipo'} → ${upgrade.name}`}
      icon={
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-soft text-accent">
          <Rocket size={15} />
        </span>
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" form="complete-upgrade-form" loading={saving}>
            Completar
          </Button>
        </>
      }
    >
      <form id="complete-upgrade-form" onSubmit={submit} noValidate className="space-y-4">
        <div className={formGrid}>
          <Field label="Precio pagado (unitario)" error={errors.price} htmlFor="cu-price">
            <MoneyInput id="cu-price" value={values.price} invalid={!!errors.price} onChange={(v) => set('price', v)} />
          </Field>
          <Field label="Fecha" required error={errors.date} htmlFor="cu-date">
            <Input id="cu-date" type="date" value={values.date} invalid={!!errors.date} onChange={(e) => set('date', e.target.value)} />
          </Field>
        </div>
        <Switch
          checked={values.replace}
          onChange={(v) => set('replace', v)}
          label={`Reemplazar “${current?.name ?? 'equipo anterior'}”`}
          description="El equipo anterior deja de contarse como parte del equipamiento actual (queda en el historial). Desactivalo si vas a seguir usando los dos."
        />
      </form>
    </Modal>
  );
}
