import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Copy, Lightbulb, Plus, Receipt, Save, Sprout, Trash2, X, Zap } from 'lucide-react';
import { useData } from '../store/DataProvider.tsx';
import { Card } from '../components/ui/Card.tsx';
import { Button } from '../components/ui/Button.tsx';
import { Field, Input, MoneyInput, Select, Switch, Textarea } from '../components/ui/Field.tsx';
import { EmptyState } from '../components/ui/Layout.tsx';
import { useConfirm } from '../components/ui/Confirm.tsx';
import { useToast } from '../components/ui/Toast.tsx';
import { ChoiceChips } from '../components/forms/common.tsx';
import { BatchResults } from '../components/production/BatchResults.tsx';
import { useEquipmentInvested } from './Production.tsx';
import { api } from '../lib/api.ts';
import { ars, formatMoneyInput, num, parseMoney } from '../lib/format.ts';
import { cn } from '../lib/cn.ts';
import { handleSubmitError, validate, type FieldErrors } from '../lib/validation.ts';
import { computeBatch } from '../../shared/production.ts';
import { BATCH_STATUSES, BATCH_STATUS_LABELS, UNITS, UNIT_LABELS, batchInput, type Batch, type BatchStatus, type Unit, type YieldMethod } from '../../shared/schemas.ts';

interface LineState {
  id: string;
  name: string;
  watts: string;
  hoursPerDay: string;
}
interface CostState {
  id: string;
  name: string;
  amount: string;
}
interface FormState {
  name: string;
  projectId: string;
  status: BatchStatus;
  startDate: string;
  durationWeeks: string;
  method: YieldMethod;
  plants: string;
  yieldPerPlant: string;
  totalYield: string;
  unit: Unit;
  pricePerUnit: string;
  variancePct: string;
  kwhPrice: string;
  powerLines: LineState[];
  costLines: CostState[];
  amortize: boolean;
  amortizeBatches: string;
  actualYield: string;
  actualPricePerUnit: string;
  notes: string;
}

const rid = () => Math.random().toString(36).slice(2, 10);

/** Número decimal flexible ("1.5", "1,5", "1.500"); vacío → valor por defecto. */
function parseNum(v: string, empty = 0): number {
  if (v.trim() === '') return empty;
  return parseMoney(v);
}

function toForm(b: Batch | null, defaults: { name: string; kwhPrice: number; projectId: string }): FormState {
  if (b) {
    return {
      name: b.name,
      projectId: b.projectId ?? '',
      status: b.status,
      startDate: b.startDate ?? '',
      durationWeeks: String(b.durationWeeks),
      method: b.method,
      plants: String(b.plants),
      yieldPerPlant: b.yieldPerPlant ? num(b.yieldPerPlant) : '',
      totalYield: b.totalYield ? num(b.totalYield) : '',
      unit: b.unit,
      pricePerUnit: b.pricePerUnit ? formatMoneyInput(b.pricePerUnit) : '',
      variancePct: String(b.variancePct),
      kwhPrice: b.kwhPrice ? formatMoneyInput(b.kwhPrice) : '',
      powerLines: b.powerLines.map((l) => ({ id: l.id, name: l.name, watts: String(l.watts), hoursPerDay: String(l.hoursPerDay) })),
      costLines: b.costLines.map((c) => ({ id: c.id, name: c.name, amount: c.amount ? formatMoneyInput(c.amount) : '' })),
      amortize: b.amortize,
      amortizeBatches: String(b.amortizeBatches),
      actualYield: b.actualYield !== null ? num(b.actualYield) : '',
      actualPricePerUnit: b.actualPricePerUnit !== null ? formatMoneyInput(b.actualPricePerUnit) : '',
      notes: b.notes,
    };
  }
  return {
    name: defaults.name,
    projectId: defaults.projectId,
    status: 'planificada',
    startDate: '',
    durationWeeks: '12',
    method: 'planta',
    plants: '4',
    yieldPerPlant: '',
    totalYield: '',
    unit: 'g',
    pricePerUnit: '',
    variancePct: '20',
    kwhPrice: defaults.kwhPrice ? formatMoneyInput(defaults.kwhPrice) : '',
    powerLines: [
      { id: rid(), name: 'Iluminación', watts: '', hoursPerDay: '12' },
      { id: rid(), name: 'Extracción y ventilación', watts: '', hoursPerDay: '24' },
    ],
    costLines: [
      { id: rid(), name: 'Sustrato / medio', amount: '' },
      { id: rid(), name: 'Nutrientes y aditivos', amount: '' },
      { id: rid(), name: 'Semillas / esquejes', amount: '' },
    ],
    amortize: false,
    amortizeBatches: '10',
    actualYield: '',
    actualPricePerUnit: '',
    notes: '',
  };
}

function toPayload(f: FormState) {
  return {
    projectId: f.projectId || null,
    name: f.name,
    status: f.status,
    startDate: f.startDate || null,
    durationWeeks: Number.parseInt(f.durationWeeks, 10),
    method: f.method,
    plants: f.method === 'planta' ? Number.parseInt(f.plants || '0', 10) : 0,
    yieldPerPlant: f.method === 'planta' ? parseNum(f.yieldPerPlant) : 0,
    totalYield: f.method === 'total' ? parseNum(f.totalYield) : 0,
    unit: f.unit,
    pricePerUnit: parseNum(f.pricePerUnit),
    variancePct: parseNum(f.variancePct),
    kwhPrice: parseNum(f.kwhPrice),
    powerLines: f.powerLines.map((l) => ({ id: l.id, name: l.name, watts: parseNum(l.watts), hoursPerDay: parseNum(l.hoursPerDay) })),
    costLines: f.costLines.map((c) => ({ id: c.id, name: c.name, amount: parseNum(c.amount) })),
    amortize: f.amortize,
    amortizeBatches: Number.parseInt(f.amortizeBatches || '0', 10),
    actualYield: f.actualYield.trim() === '' ? null : parseNum(f.actualYield),
    actualPricePerUnit: f.actualPricePerUnit.trim() === '' ? null : parseNum(f.actualPricePerUnit),
    notes: f.notes,
  };
}

/** Versión "segura" para el cálculo en vivo (NaN → 0). */
function safe(n: number) {
  return Number.isFinite(n) ? n : 0;
}

export function BatchEditor() {
  const { id } = useParams();
  const isNew = !id || id === 'nueva';
  const { data, activeProject, refresh, loading } = useData();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const investedFor = useEquipmentInvested();
  const batch = isNew ? null : (data.batches.find((b) => b.id === id) ?? null);

  const lastKwh = [...data.batches].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.kwhPrice ?? 0;
  const [form, setForm] = useState<FormState>(() =>
    toForm(batch, { name: `Tanda ${data.batches.length + 1}`, kwhPrice: lastKwh, projectId: activeProject?.id ?? '' }),
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!loading) {
      setForm(toForm(batch, { name: `Tanda ${data.batches.length + 1}`, kwhPrice: lastKwh, projectId: activeProject?.id ?? '' }));
      setErrors({});
      setDirty(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, loading, batch?.updatedAt]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setDirty(true);
    setErrors((e) => {
      if (!e[key as string]) return e;
      const next = { ...e };
      delete next[key as string];
      return next;
    });
  };

  const payload = toPayload(form);
  const invested = investedFor(payload.projectId);
  const result = useMemo(
    () =>
      computeBatch(
        {
          durationWeeks: Math.max(0, safe(payload.durationWeeks)),
          method: payload.method,
          plants: safe(payload.plants),
          yieldPerPlant: safe(payload.yieldPerPlant),
          totalYield: safe(payload.totalYield),
          pricePerUnit: safe(payload.pricePerUnit),
          variancePct: safe(payload.variancePct),
          kwhPrice: safe(payload.kwhPrice),
          powerLines: payload.powerLines.map((l) => ({ ...l, watts: safe(l.watts), hoursPerDay: safe(l.hoursPerDay) })),
          costLines: payload.costLines.map((c) => ({ ...c, amount: safe(c.amount) })),
          amortize: payload.amortize,
          amortizeBatches: Math.max(1, safe(payload.amortizeBatches)),
          actualYield: payload.actualYield === null ? null : safe(payload.actualYield),
          actualPricePerUnit: payload.actualPricePerUnit === null ? null : safe(payload.actualPricePerUnit),
        },
        invested,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(payload), invested],
  );

  if (!isNew && !batch && !loading) {
    return (
      <EmptyState
        icon={Sprout}
        title="Tanda no encontrada"
        action={
          <Button variant="primary" onClick={() => navigate('/produccion')}>
            Volver a Producción
          </Button>
        }
      />
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const res = validate(batchInput, payload);
    if (!res.ok) {
      setErrors(res.errors);
      toast.error('Revisá los campos marcados');
      document.querySelector('[aria-invalid="true"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setSaving(true);
    try {
      if (batch) {
        await api.update('batches', batch.id, payload);
        await refresh();
        toast.success('Tanda guardada');
        setDirty(false);
      } else {
        const created = await api.create('batches', payload);
        await refresh();
        toast.success('Tanda creada');
        navigate(`/produccion/${created.id}`, { replace: true });
      }
    } catch (err) {
      handleSubmitError(err, setErrors, toast.error);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!batch) return;
    if (!(await confirm({ title: 'Eliminar tanda', message: `¿Eliminar “${batch.name}”?`, confirmLabel: 'Eliminar', danger: true }))) return;
    try {
      await api.remove('batches', batch.id);
      await refresh();
      toast.success('Tanda eliminada');
      navigate('/produccion');
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    }
  };

  const duplicate = async () => {
    const res = validate(batchInput, { ...payload, name: `${form.name} (copia)`.slice(0, 80), status: 'planificada', actualYield: null, actualPricePerUnit: null });
    if (!res.ok) {
      setErrors(res.errors);
      return;
    }
    try {
      const created = await api.create('batches', res.data);
      await refresh();
      toast.success('Tanda duplicada');
      navigate(`/produccion/${created.id}`);
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    }
  };

  const unit = UNIT_LABELS[form.unit];
  const lineErr = (i: number, field: string, kind: 'powerLines' | 'costLines') => errors[`${kind}.${i}.${field}`];

  return (
    <form onSubmit={submit} noValidate className="animate-fade-in pb-20 lg:pb-0">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate('/produccion')} aria-label="Volver a Producción">
            <ArrowLeft size={18} />
          </Button>
          <div className="min-w-0">
            <div className="text-xs text-fg-3">Producción · {isNew ? 'Nueva tanda' : 'Editar tanda'}</div>
            <h1 className="truncate text-xl font-semibold tracking-tight sm:text-2xl">{form.name || 'Sin nombre'}</h1>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {batch && (
            <>
              <Button icon={Copy} onClick={() => void duplicate()}>
                Duplicar
              </Button>
              <Button variant="ghost" icon={Trash2} onClick={() => void remove()}>
                Eliminar
              </Button>
            </>
          )}
          <Button type="submit" variant="primary" icon={Save} loading={saving} disabled={!isNew && !dirty}>
            {isNew ? 'Guardar tanda' : dirty ? 'Guardar cambios' : 'Guardado'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_440px]">
        <div className="space-y-4">
          <Section title="Datos de la tanda" icon={Sprout}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Nombre" required error={errors.name} htmlFor="b-name" className="sm:col-span-2">
                <Input id="b-name" value={form.name} invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} placeholder="Ej.: Tanda primavera" />
              </Field>
              <Field label="Duración (semanas)" required error={errors.durationWeeks} htmlFor="b-weeks" hint={`${safe(payload.durationWeeks) * 7} días`}>
                <Input id="b-weeks" type="number" min={1} max={104} inputMode="numeric" value={form.durationWeeks} invalid={!!errors.durationWeeks} onChange={(e) => set('durationWeeks', e.target.value)} />
              </Field>
              <Field label="Inicio (opcional)" error={errors.startDate} htmlFor="b-start">
                <Input id="b-start" type="date" value={form.startDate} onChange={(e) => set('startDate', e.target.value)} />
              </Field>
              <Field label="Estado">
                <ChoiceChips
                  value={form.status}
                  onChange={(v) => set('status', v)}
                  options={BATCH_STATUSES.map((s) => ({ value: s, label: BATCH_STATUS_LABELS[s] }))}
                  label="Estado"
                />
              </Field>
              <Field label="Proyecto" htmlFor="b-project" hint="Define qué inversión se usa para amortizar y calcular el recupero.">
                <Select id="b-project" value={form.projectId} onChange={(e) => set('projectId', e.target.value)}>
                  <option value="">Todos los proyectos</option>
                  {data.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </Section>

          <Section title="Producción estimada" icon={Sprout} description="Cuánto esperás cosechar en esta tanda.">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <ChoiceChips
                  value={form.method}
                  onChange={(v) => set('method', v)}
                  options={[
                    { value: 'planta', label: 'Por planta' },
                    { value: 'total', label: 'Total de la tanda' },
                  ]}
                  label="Método de estimación"
                />
                <ChoiceChips value={form.unit} onChange={(v) => set('unit', v)} options={UNITS.map((u) => ({ value: u, label: UNIT_LABELS[u].long }))} label="Unidad" />
              </div>
              {form.method === 'planta' ? (
                <div className="grid grid-cols-2 gap-4">
                  <Field label="Plantas" required error={errors.plants} htmlFor="b-plants">
                    <Input id="b-plants" type="number" min={1} inputMode="numeric" value={form.plants} invalid={!!errors.plants} onChange={(e) => set('plants', e.target.value)} />
                  </Field>
                  <Field label={`Rendimiento por planta (${unit.short})`} required error={errors.yieldPerPlant} htmlFor="b-ypp">
                    <Input id="b-ypp" inputMode="decimal" value={form.yieldPerPlant} invalid={!!errors.yieldPerPlant} onChange={(e) => set('yieldPerPlant', e.target.value)} placeholder="0" />
                  </Field>
                </div>
              ) : (
                <Field label={`Producción total (${unit.short})`} required error={errors.totalYield} htmlFor="b-total">
                  <Input id="b-total" inputMode="decimal" value={form.totalYield} invalid={!!errors.totalYield} onChange={(e) => set('totalYield', e.target.value)} placeholder="0" />
                </Field>
              )}
              <div className="grid grid-cols-2 gap-4">
                <Field label={`Precio de venta por ${unit.short}`} error={errors.pricePerUnit} htmlFor="b-price" hint="O el valor de mercado, si no vendés.">
                  <MoneyInput id="b-price" value={form.pricePerUnit} invalid={!!errors.pricePerUnit} onChange={(v) => set('pricePerUnit', v)} />
                </Field>
                <Field label="Variación de escenarios (%)" error={errors.variancePct} htmlFor="b-var" hint={`± ${safe(payload.variancePct)}% para conservador / optimista`}>
                  <Input id="b-var" type="number" min={0} max={90} inputMode="numeric" value={form.variancePct} invalid={!!errors.variancePct} onChange={(e) => set('variancePct', e.target.value)} />
                </Field>
              </div>
            </div>
          </Section>

          <Section
            title="Consumo eléctrico"
            icon={Zap}
            description="Potencia y horas por día de cada equipo durante la tanda."
            aside={<span className="tabular text-sm font-semibold">{ars(result.electricity)}</span>}
          >
            <div className="space-y-3">
              <Field label="Precio del kWh" error={errors.kwhPrice} htmlFor="b-kwh" hint="Mirá tu factura: total a pagar ÷ kWh consumidos." className="max-w-xs">
                <MoneyInput id="b-kwh" value={form.kwhPrice} invalid={!!errors.kwhPrice} onChange={(v) => set('kwhPrice', v)} />
              </Field>
              <div className="space-y-2">
                <div className="hidden grid-cols-[minmax(0,1fr)_110px_90px_110px_36px] gap-2 px-1 text-[11px] text-fg-3 sm:grid">
                  <span>Equipo</span>
                  <span>Watts</span>
                  <span>Horas/día</span>
                  <span className="text-right">Costo</span>
                  <span />
                </div>
                {form.powerLines.map((l, i) => (
                  <div key={l.id} className="grid grid-cols-[minmax(0,1fr)_36px] gap-2 rounded-xl border border-line p-2 sm:grid-cols-[minmax(0,1fr)_110px_90px_110px_36px] sm:items-center sm:border-0 sm:p-0">
                    <Input
                      value={l.name}
                      aria-label={`Nombre del consumo ${i + 1}`}
                      invalid={!!lineErr(i, 'name', 'powerLines')}
                      onChange={(e) => set('powerLines', form.powerLines.map((x) => (x.id === l.id ? { ...x, name: e.target.value } : x)))}
                    />
                    <Button variant="ghost" size="icon" className="sm:order-last" aria-label={`Quitar ${l.name || 'consumo'}`} onClick={() => set('powerLines', form.powerLines.filter((x) => x.id !== l.id))}>
                      <X size={15} />
                    </Button>
                    <div className="col-span-2 grid grid-cols-3 gap-2 sm:col-span-1 sm:contents">
                      <div className="relative">
                        <Input
                          inputMode="decimal"
                          value={l.watts}
                          placeholder="0"
                          aria-label={`Watts de ${l.name || 'consumo'}`}
                          invalid={!!lineErr(i, 'watts', 'powerLines')}
                          onChange={(e) => set('powerLines', form.powerLines.map((x) => (x.id === l.id ? { ...x, watts: e.target.value } : x)))}
                          className="pr-7"
                        />
                        <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-fg-3">W</span>
                      </div>
                      <div className="relative">
                        <Input
                          inputMode="decimal"
                          value={l.hoursPerDay}
                          aria-label={`Horas por día de ${l.name || 'consumo'}`}
                          invalid={!!lineErr(i, 'hoursPerDay', 'powerLines')}
                          onChange={(e) => set('powerLines', form.powerLines.map((x) => (x.id === l.id ? { ...x, hoursPerDay: e.target.value } : x)))}
                          className="pr-6"
                        />
                        <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-fg-3">h</span>
                      </div>
                      <div className="tabular flex h-9 items-center justify-end text-sm text-fg-2">{ars(result.power[i]?.cost ?? 0)}</div>
                    </div>
                    {(lineErr(i, 'name', 'powerLines') || lineErr(i, 'watts', 'powerLines') || lineErr(i, 'hoursPerDay', 'powerLines')) && (
                      <p className="col-span-full text-xs text-danger" role="alert">
                        {lineErr(i, 'name', 'powerLines') ?? lineErr(i, 'watts', 'powerLines') ?? lineErr(i, 'hoursPerDay', 'powerLines')}
                      </p>
                    )}
                  </div>
                ))}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="subtle"
                    icon={Plus}
                    onClick={() => set('powerLines', [...form.powerLines, { id: rid(), name: '', watts: '', hoursPerDay: '24' }])}
                    disabled={form.powerLines.length >= 30}
                  >
                    Agregar consumo
                  </Button>
                  <span className="text-xs text-fg-3">
                    {num(Math.round(result.kwh))} kWh · {ars(result.electricity)}
                  </span>
                </div>
              </div>
            </div>
          </Section>

          <Section
            title="Insumos y otros costos"
            icon={Receipt}
            description="Todo lo que gastás específicamente en esta tanda."
            aside={<span className="tabular text-sm font-semibold">{ars(result.supplies)}</span>}
          >
            <div className="space-y-2">
              {form.costLines.map((c, i) => (
                <div key={c.id}>
                  <div className="grid grid-cols-[minmax(0,1fr)_140px_36px] items-center gap-2">
                    <Input
                      value={c.name}
                      aria-label={`Concepto ${i + 1}`}
                      invalid={!!lineErr(i, 'name', 'costLines')}
                      onChange={(e) => set('costLines', form.costLines.map((x) => (x.id === c.id ? { ...x, name: e.target.value } : x)))}
                    />
                    <MoneyInput
                      value={c.amount}
                      aria-label={`Importe de ${c.name || 'concepto'}`}
                      invalid={!!lineErr(i, 'amount', 'costLines')}
                      onChange={(v) => set('costLines', form.costLines.map((x) => (x.id === c.id ? { ...x, amount: v } : x)))}
                    />
                    <Button variant="ghost" size="icon" aria-label={`Quitar ${c.name || 'concepto'}`} onClick={() => set('costLines', form.costLines.filter((x) => x.id !== c.id))}>
                      <X size={15} />
                    </Button>
                  </div>
                  {(lineErr(i, 'name', 'costLines') || lineErr(i, 'amount', 'costLines')) && (
                    <p className="mt-1 text-xs text-danger" role="alert">
                      {lineErr(i, 'name', 'costLines') ?? lineErr(i, 'amount', 'costLines')}
                    </p>
                  )}
                </div>
              ))}
              <Button
                size="sm"
                variant="subtle"
                icon={Plus}
                onClick={() => set('costLines', [...form.costLines, { id: rid(), name: '', amount: '' }])}
                disabled={form.costLines.length >= 50}
              >
                Agregar costo
              </Button>
            </div>
          </Section>

          <Section title="Amortización del equipamiento" icon={Lightbulb} description="Repartí lo que invertiste en equipos entre varias tandas.">
            <div className="space-y-3">
              <Switch
                checked={form.amortize}
                onChange={(v) => set('amortize', v)}
                label="Descontar amortización del equipamiento"
                description={`Inversión del ${form.projectId ? 'proyecto' : 'total de proyectos'}: ${ars(invested)}`}
              />
              {form.amortize && (
                <div className="flex flex-wrap items-end gap-4">
                  <Field label="Repartir en (tandas)" error={errors.amortizeBatches} htmlFor="b-amo" className="w-40">
                    <Input id="b-amo" type="number" min={1} inputMode="numeric" value={form.amortizeBatches} invalid={!!errors.amortizeBatches} onChange={(e) => set('amortizeBatches', e.target.value)} />
                  </Field>
                  <p className="pb-2 text-sm text-fg-2">
                    = <strong className="tabular">{ars(result.amortization)}</strong> por tanda
                  </p>
                </div>
              )}
            </div>
          </Section>

          <Section title="Resultado real (opcional)" icon={Sprout} description="Cuando termines la tanda, cargá lo que realmente obtuviste para comparar.">
            <div className="grid grid-cols-2 gap-4">
              <Field label={`Producción real (${unit.short})`} error={errors.actualYield} htmlFor="b-actual">
                <Input id="b-actual" inputMode="decimal" value={form.actualYield} invalid={!!errors.actualYield} onChange={(e) => set('actualYield', e.target.value)} placeholder="—" />
              </Field>
              <Field label={`Precio real por ${unit.short}`} error={errors.actualPricePerUnit} htmlFor="b-actual-price" hint="Vacío = el estimado">
                <MoneyInput id="b-actual-price" value={form.actualPricePerUnit} invalid={!!errors.actualPricePerUnit} onChange={(v) => set('actualPricePerUnit', v)} placeholder="—" />
              </Field>
            </div>
          </Section>

          <Section title="Notas">
            <Textarea value={form.notes} onChange={(e) => set('notes', e.target.value)} aria-label="Notas de la tanda" placeholder="Supuestos, variedades, ideas para la próxima…" />
          </Section>
        </div>

        <aside className="lg:sticky lg:top-6 lg:self-start">
          <BatchResults r={result} unit={form.unit} equipmentInvested={invested} />
        </aside>
      </div>

      {/* Resumen fijo en celular */}
      <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-line bg-surface/90 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden">
        <div>
          <div className="text-[11px] text-fg-3">{result.profit < 0 ? 'Pérdida estimada' : 'Ganancia estimada'}</div>
          <div className={cn('tabular text-lg font-semibold', result.profit < 0 && 'text-danger')}>{ars(result.profit)}</div>
        </div>
        <Button type="submit" variant="primary" icon={Save} loading={saving} disabled={!isNew && !dirty}>
          {isNew ? 'Guardar' : dirty ? 'Guardar' : 'Guardado'}
        </Button>
      </div>
    </form>
  );
}

function Section({
  title,
  description,
  icon: Icon,
  aside,
  children,
}: {
  title: string;
  description?: string;
  icon?: typeof Zap;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          {Icon && (
            <span className="mt-px flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg-3">
              <Icon size={14} />
            </span>
          )}
          <div>
            <h2 className="text-sm font-semibold tracking-tight">{title}</h2>
            {description && <p className="mt-0.5 text-xs text-fg-3">{description}</p>}
          </div>
        </div>
        {aside}
      </div>
      {children}
    </Card>
  );
}
