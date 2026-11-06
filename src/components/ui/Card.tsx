import type { HTMLAttributes, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/cn.ts';
import { ars, pct } from '../../lib/format.ts';

export function Card({ children, className, ...rest }: { children: ReactNode; className?: string } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('rounded-xl border border-line bg-surface', className)} {...rest}>
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  description,
  action,
  icon: Icon,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  icon?: LucideIcon;
}) {
  return (
    <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-3 sm:px-5">
      <div className="min-w-0">
        <h3 className="flex items-center gap-2 text-sm font-semibold tracking-tight text-fg">
          {Icon && <Icon size={15} className="text-fg-3" />}
          {title}
        </h3>
        {description && <p className="mt-0.5 text-xs text-fg-3">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  tone = 'default',
  className,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon?: LucideIcon;
  tone?: 'default' | 'accent' | 'warning' | 'danger';
  className?: string;
}) {
  return (
    <Card className={cn('group relative overflow-hidden p-4 transition-colors hover:border-line-strong', className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] text-fg-2">{label}</span>
        {Icon && (
          <span
            className={cn(
              'flex h-7 w-7 items-center justify-center rounded-lg border border-line bg-surface-2 text-fg-3 transition-colors',
              tone === 'accent' && 'text-accent',
              tone === 'warning' && 'text-warning',
              tone === 'danger' && 'text-danger',
            )}
          >
            <Icon size={14} />
          </span>
        )}
      </div>
      <div className="mt-2 truncate text-[22px] font-semibold tracking-tight text-fg">{value}</div>
      {sub && <div className="mt-1 truncate text-xs text-fg-3">{sub}</div>}
    </Card>
  );
}

export function ProgressBar({ value, className, height = 8, color = 'var(--accent)' }: { value: number; className?: string; height?: number; color?: string }) {
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
      className={cn('w-full overflow-hidden rounded-full bg-chart-track', className)}
      style={{ height }}
    >
      <div className="h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${v * 100}%`, background: color }} />
    </div>
  );
}

export interface Segment {
  key: string;
  label: string;
  value: number;
  color: string;
  /** Color de texto dentro del segmento */
  ink?: string;
}

/** Barra segmentada (parte de un todo) con leyenda. */
export function SegmentedBar({ segments, total, height = 28 }: { segments: Segment[]; total: number; height?: number }) {
  const t = total > 0 ? total : segments.reduce((a, s) => a + s.value, 0);
  const visible = segments.filter((s) => s.value > 0);
  return (
    <div>
      <div className="flex w-full gap-[2px] overflow-hidden rounded-md" style={{ height }} role="img" aria-label={segments.map((s) => `${s.label}: ${ars(s.value)}`).join(', ')}>
        {t === 0 || visible.length === 0 ? (
          <div className="h-full w-full rounded-md bg-chart-track" />
        ) : (
          visible.map((s) => {
            const share = s.value / t;
            return (
              <div
                key={s.key}
                title={`${s.label}: ${ars(s.value)} (${pct(share)})`}
                className="group relative flex h-full min-w-[3px] items-center overflow-hidden rounded-[4px] transition-[width] duration-700 ease-out"
                style={{ width: `${share * 100}%`, background: s.color }}
              >
                {height >= 24 && share >= 0.12 && (
                  <span className="truncate px-2 text-[11px] font-semibold" style={{ color: s.ink ?? '#ffffff' }}>
                    {pct(share)}
                  </span>
                )}
              </div>
            );
          })
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
        {segments.map((s) => (
          <div key={s.key} className="flex items-center gap-1.5 text-xs text-fg-2">
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: s.color }} />
            {s.label}
            <span className="tabular text-fg">{ars(s.value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
