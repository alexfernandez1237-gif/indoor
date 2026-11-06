import type { ReactNode } from 'react';
import { Search, type LucideIcon } from 'lucide-react';
import { cn } from '../../lib/cn.ts';
import { Select } from './Field.tsx';

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight text-fg sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-fg-3">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-14 text-center animate-fade-in', className)}>
      <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface-2 text-fg-3">
        <Icon size={20} />
      </div>
      <h3 className="text-sm font-semibold text-fg">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-fg-3">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Buscar…',
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={cn('relative', className)}>
      <Search size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-fg-3" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-9 w-full rounded-lg border border-line bg-surface pr-3 pl-8 text-sm text-fg outline-none placeholder:text-fg-3 hover:border-line-strong focus:border-accent focus:ring-3 focus:ring-accent-soft"
      />
    </div>
  );
}

export function FilterSelect<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  label: string;
  className?: string;
}) {
  return (
    <div className={cn('min-w-0', className)}>
      <Select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)} className="text-[13px]">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    </div>
  );
}

export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="mb-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">{children}</div>;
}

/** Tabs simples tipo "segmented control". */
export function Tabs<T extends string>({
  value,
  onChange,
  tabs,
}: {
  value: T;
  onChange: (v: T) => void;
  tabs: { value: T; label: string; count?: number }[];
}) {
  return (
    <div className="card-surface mb-4 flex w-full gap-1 overflow-x-auto rounded-xl p-1 sm:w-fit" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={cn(
            'flex h-8 flex-1 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2 text-[13px] whitespace-nowrap transition-colors sm:flex-none sm:px-3',
            value === t.value ? 'bg-surface-3 font-medium text-fg shadow-sm' : 'text-fg-3 hover:text-fg',
          )}
        >
          {t.label}
          {t.count !== undefined && <span className="tabular text-xs text-fg-3">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export const th = 'px-3 py-2.5 text-left text-xs font-medium whitespace-nowrap text-fg-3 first:pl-4 last:pr-4';
export const td = 'px-3 py-2.5 align-middle first:pl-4 last:pr-4';
