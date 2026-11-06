import type { ReactNode } from 'react';
import { Ban, Check, Circle, CircleDot } from 'lucide-react';
import { cn } from '../../lib/cn.ts';
import { categoryIcon } from '../../lib/icons.ts';
import {
  CONDITION_LABELS,
  PENDING_STATUS_LABELS,
  PRIORITY_LABELS,
  type Category,
  type Condition,
  type PendingStatus,
  type Priority,
} from '../../../shared/schemas.ts';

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

export function StatusBadge({ status }: { status: PendingStatus }) {
  const Icon = status === 'comprado' ? Check : status === 'descartado' ? Ban : CircleDot;
  return (
    <span className={cn(pill, status === 'comprado' && 'border-transparent bg-accent-soft', status === 'descartado' && 'opacity-70')}>
      <Icon
        size={12}
        className={cn(status === 'comprado' && 'text-accent', status === 'pendiente' && 'text-warning', status === 'descartado' && 'text-fg-3')}
      />
      {PENDING_STATUS_LABELS[status]}
    </span>
  );
}

export function ConditionBadge({ condition }: { condition: Condition }) {
  const color = condition === 'nuevo' ? 'var(--accent)' : condition === 'usado' ? 'var(--info)' : 'var(--danger)';
  return (
    <span className={pill}>
      <Circle size={7} fill={color} stroke="none" />
      {CONDITION_LABELS[condition]}
    </span>
  );
}

export function Tag({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn(pill, className)}>{children}</span>;
}
