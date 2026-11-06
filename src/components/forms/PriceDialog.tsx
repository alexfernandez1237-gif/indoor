import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { LineChart, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, Input, MoneyInput, Switch, useFormState } from '../ui/Field.tsx';
import { useToast } from '../ui/Toast.tsx';
import { useConfirm } from '../ui/Confirm.tsx';
import { PriceChart } from '../charts/PriceChart.tsx';
import { useData } from '../../store/DataProvider.tsx';
import { api } from '../../lib/api.ts';
import { ars, formatDate, formatMoneyInput, parseMoney, pct, todayISO } from '../../lib/format.ts';
import { handleSubmitError, validate } from '../../lib/validation.ts';
import { cn } from '../../lib/cn.ts';
import { priceTrend } from '../../../shared/calc.ts';
import { priceInput, type PendingItem } from '../../../shared/schemas.ts';

/** Historial de precios de un pendiente + registro de nuevas cotizaciones. */
export function PriceDialog({ pendingId, onClose }: { pendingId: string | null; onClose: () => void }) {
  const { data, refresh } = useData();
  const toast = useToast();
  const confirm = useConfirm();
  const [saving, setSaving] = useState(false);
  const pending: PendingItem | undefined = data.pending.find((p) => p.id === pendingId);
  const trend = useMemo(() => priceTrend(pendingId ?? '', data.priceHistory), [pendingId, data.priceHistory]);

  const { values, set, setValues, errors, setErrors } = useFormState({
    price: '',
    date: todayISO(),
    note: '',
    updateEstimate: true,
  });

  useEffect(() => {
    if (pending) {
      setValues({ price: formatMoneyInput(pending.estimatedUnitPrice), date: todayISO(), note: '', updateEstimate: pending.status === 'pendiente' });
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingId]);

  if (!pendingId || !pending) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const payload = { price: parseMoney(values.price), date: values.date, note: values.note, updateEstimate: values.updateEstimate };
    const result = validate(priceInput, payload);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setSaving(true);
    try {
      await api.addPrice(pending.id, payload);
      await refresh();
      toast.success('Precio registrado');
      setValues((v) => ({ ...v, note: '' }));
    } catch (err) {
      handleSubmitError(err, setErrors, toast.error);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    if (!(await confirm({ title: 'Eliminar registro de precio', message: 'Se quitará del historial. El precio estimado actual no cambia.', confirmLabel: 'Eliminar', danger: true }))) return;
    try {
      await api.remove('price-history', id);
      await refresh();
      toast.success('Registro eliminado');
    } catch (err) {
      handleSubmitError(err, () => {}, toast.error);
    }
  };

  const TrendIcon = trend.diff > 0 ? TrendingUp : TrendingDown;

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="Historial de precios"
      description={pending.name}
      icon={
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-3 text-fg-2">
          <LineChart size={15} />
        </span>
      }
      footer={
        <Button variant="ghost" onClick={onClose}>
          Cerrar
        </Button>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-3 gap-2">
          <Stat label="Primer precio" value={trend.first !== null ? ars(trend.first) : '—'} />
          <Stat label="Último precio" value={trend.last !== null ? ars(trend.last) : '—'} />
          <Stat
            label="Último cambio"
            value={
              trend.previous !== null && trend.diff !== 0 ? (
                <span className={cn('inline-flex items-center gap-1', trend.diff > 0 ? 'text-danger' : 'text-accent')}>
                  <TrendIcon size={13} />
                  {trend.diff > 0 ? '+' : ''}
                  {pct(trend.pct, true)}
                </span>
              ) : (
                'Sin cambios'
              )
            }
          />
        </div>

        {trend.entries.length >= 2 && <PriceChart entries={trend.entries} />}

        <div>
          <h4 className="mb-2 text-xs font-medium text-fg-3">Registros</h4>
          {trend.entries.length === 0 ? (
            <p className="text-sm text-fg-3">Todavía no hay precios registrados.</p>
          ) : (
            <ul className="divide-y divide-line rounded-lg border border-line">
              {[...trend.entries].reverse().map((e, idx, arr) => {
                const prev = arr[idx + 1]?.price;
                const d = prev !== undefined ? e.price - prev : 0;
                return (
                  <li key={e.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <span className="w-24 shrink-0 text-xs text-fg-3">{formatDate(e.date)}</span>
                    <span className="min-w-0 flex-1 truncate text-fg-2">{e.note || '—'}</span>
                    {d !== 0 && (
                      <span className={cn('tabular text-xs', d > 0 ? 'text-danger' : 'text-accent')}>
                        {d > 0 ? '+' : ''}
                        {ars(d)}
                      </span>
                    )}
                    <span className="tabular w-28 text-right font-medium text-fg">{ars(e.price)}</span>
                    <Button size="icon-sm" variant="ghost" onClick={() => void remove(e.id)} aria-label="Eliminar registro">
                      <Trash2 size={13} />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <form onSubmit={submit} noValidate className="space-y-3 rounded-xl border border-line bg-surface-2 p-4">
          <h4 className="text-sm font-medium text-fg">Registrar nuevo precio</h4>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Precio unitario" required error={errors.price} htmlFor="h-price">
              <MoneyInput id="h-price" value={values.price} invalid={!!errors.price} onChange={(v) => set('price', v)} />
            </Field>
            <Field label="Fecha" required error={errors.date} htmlFor="h-date">
              <Input id="h-date" type="date" value={values.date} invalid={!!errors.date} onChange={(e) => set('date', e.target.value)} />
            </Field>
            <Field label="Nota" error={errors.note} htmlFor="h-note">
              <Input id="h-note" value={values.note} onChange={(e) => set('note', e.target.value)} placeholder="Ej.: oferta, otra tienda" />
            </Field>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            {pending.status === 'pendiente' ? (
              <Switch checked={values.updateEstimate} onChange={(v) => set('updateEstimate', v)} label="Actualizar el precio estimado" />
            ) : (
              <span />
            )}
            <Button type="submit" variant="primary" size="sm" loading={saving}>
              Registrar precio
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-surface-2 px-3 py-2">
      <div className="text-[11px] text-fg-3">{label}</div>
      <div className="tabular mt-0.5 text-sm font-medium text-fg">{value}</div>
    </div>
  );
}
