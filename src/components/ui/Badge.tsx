import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { cn } from '../../lib/cn.ts';
import { categoryIcon } from '../../lib/icons.ts';
import { PRIORITY_LABELS, type Category, type Priority } from '../../../shared/schemas.ts';

const pill = 'inline-flex items-center gap-1.5 rounded-md border border-line bg-surface-2 px-1.5 py-0.5 text-xs whitespace-nowrap text-fg-2';

export function CategoryChip({ category, className }: { category?: Category | null; className?: string }) {
  if (!category) return <span className={cn(pill, className)}>Sin categoría</span>;
  const Icon = categoryIcon(category.icon);
  return (
    <span className={cn(pill, 'max-w-full', className)} title={category.name}>
      <Icon size={12} style={{ color: category.color }} className="shrink-0" />
      <span className="truncate">{category.name}</span>
    </span>
  );
}

/** Icono de categoría en un recuadro con el color de la categoría. */
export function CategoryIcon({ category, size = 32 }: { category?: Category | null; size?: number }) {
  const Icon = categoryIcon(category?.icon);
  const color = category?.color ?? 'var(--text-3)';
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-[10px]"
      style={{ width: size, height: size, background: `color-mix(in srgb, ${color} 14%, transparent)`, color }}
      aria-hidden
    >
      <Icon size={Math.round(size * 0.47)} />
    </span>
  );
}

export const PRIORITY_COLORS: Record<Priority, string> = {
  urgente: 'var(--danger)',
  alta: '#f0803c',
  media: 'var(--warning)',
  baja: 'var(--text-3)',
};

export function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span className={pill}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: PRIORITY_COLORS[priority] }} />
      {PRIORITY_LABELS[priority]}
    </span>
  );
}

export function OwnedBadge() {
  return (
    <span className={cn(pill, 'border-transparent bg-accent-soft text-fg')}>
      <Check size={12} className="text-accent" strokeWidth={3} />
      Lo tengo
    </span>
  );
}

export function Tag({ children, className, title }: { children: ReactNode; className?: string; title?: string }) {
  return (
    <span className={cn(pill, className)} title={title}>
      {children}
    </span>
  );
}
