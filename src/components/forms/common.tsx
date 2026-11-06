import { Check } from 'lucide-react';
import { useData } from '../../store/DataProvider.tsx';
import { Combobox, Field, Select } from '../ui/Field.tsx';
import { CATEGORY_ICONS, SWATCHES } from '../../lib/icons.ts';
import { cn } from '../../lib/cn.ts';

export function ProjectField({
  value,
  onChange,
  error,
  allowNone,
  noneLabel = 'General (todos los proyectos)',
}: {
  value: string;
  onChange: (v: string) => void;
  error?: string;
  allowNone?: boolean;
  noneLabel?: string;
}) {
  const { data } = useData();
  return (
    <Field label="Proyecto" required={!allowNone} error={error} htmlFor="f-project">
      <Select id="f-project" value={value} invalid={!!error} onChange={(e) => onChange(e.target.value)}>
        {allowNone && <option value="">{noneLabel}</option>}
        {!allowNone && !value && <option value="">Elegí un proyecto</option>}
        {data.projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

export function CategoryField({
  value,
  onChange,
  error,
  allowNone,
  required = true,
}: {
  value: string;
  onChange: (v: string) => void;
  error?: string;
  allowNone?: boolean;
  required?: boolean;
}) {
  const { data } = useData();
  return (
    <Field label="Categoría" required={required} error={error} htmlFor="f-category">
      <Select id="f-category" value={value} invalid={!!error} onChange={(e) => onChange(e.target.value)}>
        {allowNone ? <option value="">Sin categoría</option> : !value && <option value="">Elegí una categoría</option>}
        {data.categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

export function SupplierField({
  value,
  onChange,
  error,
  label = 'Tienda o proveedor',
}: {
  value: string;
  onChange: (v: string) => void;
  error?: string;
  label?: string;
}) {
  const { data } = useData();
  const exists = !value.trim() || data.suppliers.some((s) => s.name.trim().toLowerCase() === value.trim().toLowerCase());
  return (
    <Field
      label={label}
      error={error}
      htmlFor="f-supplier"
      hint={!exists ? 'Se agregará como nuevo proveedor al guardar' : undefined}
    >
      <Combobox
        id="f-supplier"
        value={value}
        onChange={onChange}
        invalid={!!error}
        placeholder="Elegí o escribí uno nuevo"
        options={data.suppliers.map((s) => s.name)}
      />
    </Field>
  );
}

export function ColorPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Color">
      {SWATCHES.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value.toLowerCase() === c}
          aria-label={c}
          onClick={() => onChange(c)}
          className={cn(
            'flex h-7 w-7 items-center justify-center rounded-full ring-offset-2 ring-offset-surface transition-transform hover:scale-110',
            value.toLowerCase() === c && 'ring-2 ring-fg-2',
          )}
          style={{ background: c }}
        >
          {value.toLowerCase() === c && <Check size={13} className="text-white mix-blend-difference" />}
        </button>
      ))}
    </div>
  );
}

export function IconPicker({ value, onChange, color }: { value: string; onChange: (v: string) => void; color: string }) {
  return (
    <div className="grid grid-cols-8 gap-1.5" role="radiogroup" aria-label="Icono">
      {Object.entries(CATEGORY_ICONS).map(([name, Icon]) => (
        <button
          key={name}
          type="button"
          role="radio"
          aria-checked={value === name}
          aria-label={name}
          title={name}
          onClick={() => onChange(name)}
          className={cn(
            'flex aspect-square items-center justify-center rounded-lg border transition-colors',
            value === name ? 'border-accent bg-accent-soft' : 'border-line bg-surface-2 hover:border-line-strong',
          )}
        >
          <Icon size={16} style={{ color: value === name ? color : undefined }} className={value === name ? '' : 'text-fg-3'} />
        </button>
      ))}
    </div>
  );
}

export function TotalHint({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm">
      <span className="text-fg-3">{label}</span>
      <span className="tabular font-semibold text-fg">{value}</span>
    </div>
  );
}

export const formGrid = 'grid grid-cols-1 gap-4 sm:grid-cols-2';
