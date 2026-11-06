import { useId, useState, type InputHTMLAttributes, type ReactNode, type Ref, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../lib/cn.ts';
import { formatMoneyInput, parseMoney } from '../../lib/format.ts';

const controlBase =
  'w-full rounded-lg border bg-surface text-sm text-fg placeholder:text-fg-3 transition-[border-color,box-shadow] duration-150 outline-none focus:border-accent focus:ring-3 focus:ring-accent-soft disabled:opacity-60';

function borderFor(invalid?: boolean) {
  return invalid ? 'border-danger focus:border-danger focus:ring-danger-soft' : 'border-line hover:border-line-strong';
}

export function Field({
  label,
  error,
  hint,
  required,
  children,
  className,
  htmlFor,
}: {
  label?: ReactNode;
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  children: ReactNode;
  className?: string;
  htmlFor?: string;
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      {label && (
        <label htmlFor={htmlFor} className="text-[13px] font-medium text-fg-2">
          {label}
          {required && <span className="ml-0.5 text-danger">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p role="alert" className="text-xs text-danger animate-fade-in">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-fg-3">{hint}</p>
      ) : null}
    </div>
  );
}

export function Input({
  invalid,
  className,
  ref,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean; ref?: Ref<HTMLInputElement> }) {
  return <input ref={ref} aria-invalid={invalid || undefined} className={cn(controlBase, borderFor(invalid), 'h-9 px-3', className)} {...rest} />;
}

export function Textarea({
  invalid,
  className,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return (
    <textarea
      aria-invalid={invalid || undefined}
      className={cn(controlBase, borderFor(invalid), 'min-h-[84px] resize-y px-3 py-2 leading-relaxed', className)}
      {...rest}
    />
  );
}

export function Select({
  invalid,
  className,
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <div className="relative">
      <select
        aria-invalid={invalid || undefined}
        className={cn(controlBase, borderFor(invalid), 'h-9 cursor-pointer appearance-none pr-8 pl-3', className)}
        {...rest}
      >
        {children}
      </select>
      <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-fg-3" />
    </div>
  );
}

/** Importe en pesos: acepta "150.000", "1.500,50", etc. y lo formatea al salir del campo. */
export function MoneyInput({
  value,
  onChange,
  invalid,
  id,
  placeholder = '0',
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-fg-3">$</span>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        className={cn(controlBase, borderFor(invalid), 'tabular h-9 pr-3 pl-7')}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => {
          const n = parseMoney(value);
          if (!Number.isNaN(n)) onChange(formatMoneyInput(n));
        }}
        {...rest}
      />
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  id,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  id?: string;
}) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <label htmlFor={inputId} className="flex cursor-pointer items-start gap-3 select-none">
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input id={inputId} type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="h-5 w-9 rounded-full border border-line-strong bg-surface-3 transition-colors peer-checked:border-accent peer-checked:bg-accent peer-focus-visible:ring-3 peer-focus-visible:ring-accent-soft" />
        <span className="absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform duration-200 peer-checked:translate-x-4" />
      </span>
      <span className="flex flex-col">
        <span className="text-sm text-fg">{label}</span>
        {description && <span className="text-xs text-fg-3">{description}</span>}
      </span>
    </label>
  );
}

/** Campo de texto con sugerencias (datalist). */
export function Combobox({
  value,
  onChange,
  options,
  invalid,
  id,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
  invalid?: boolean;
  id?: string;
  placeholder?: string;
}) {
  const listId = useId();
  return (
    <>
      <Input id={id} list={listId} value={value} invalid={invalid} placeholder={placeholder} autoComplete="off" onChange={(e) => onChange(e.target.value)} />
      <datalist id={listId}>
        {options.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </>
  );
}

/** Estado de formulario con errores por campo. */
export function useFormState<T extends Record<string, unknown>>(initial: T) {
  const [values, setValues] = useState<T>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof T>(key: K, value: T[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => {
      if (!e[key as string]) return e;
      const next = { ...e };
      delete next[key as string];
      return next;
    });
  };
  return { values, setValues, set, errors, setErrors };
}
