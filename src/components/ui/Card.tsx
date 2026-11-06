import type { HTMLAttributes, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/cn.ts';
import { ars, pct } from '../../lib/format.ts';

export function Card({ children, className, ...rest }: { children: ReactNode; className?: string } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('card-surface rounded-2xl', className)} {...rest}>
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  description,
  action,
  icon: Icon,
  iconColor,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  icon?: LucideIcon;
  iconColor?: string;
}) {
  return (
    <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-3 sm:px-5">
      <div className="flex min-w-0 items-start gap-2.5">
        {Icon && (
          <span
            className="mt-px flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
            style={{ background: iconColor ? `color-mix(in srgb, ${iconColor} 14%, transparent)` : 'var(--surface-2)', color: iconColor ?? 'var(--text-3)' }}
          >
            <Icon size={14} />
          </span>
        )}
        <div className="min-w-0">
          <h3 className="text-sm font-semibold tracking-tight text-fg">{title}</h3>
          {description && <p className="mt-0.5 text-xs text-fg-3">{description}</p>}
        </div>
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
  tone?: 'default' | 'accent' | 'warning' | 'danger' | 'info';
  className?: string;
}) {
  const color =
    tone === 'accent' ? 'var(--accent)' : tone === 'warning' ? 'var(--warning)' : tone === 'danger' ? 'var(--danger)' : tone === 'info' ? 'var(--info)' : 'var(--text-3)';
  return (
    <Card className={cn('group relative overflow-hidden p-4 transition-[border-color,transform] duration-200 hover:-translate-y-px hover:border-line-strong', className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] text-fg-2">{label}</span>
        {Icon && (
          <span
            className="flex h-7 w-7 items-center justify-center rounded-lg"
            style={{ background: tone === 'default' ? 'var(--surface-2)' : `color-mix(in srgb, ${color} 13%, transparent)`, color }}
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

export function ProgressBar({
  value,
  className,
  height = 8,
  color = 'var(--accent)',
  glow = false,
}: {
  value: number;
  className?: string;
  height?: number;
  color?: string;
  glow?: boolean;
}) {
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
      <div
        className="h-full rounded-full transition-[width] duration-700 ease-out"
        style={{ width: `${v * 100}%`, background: color, boxShadow: glow ? `0 0 12px ${color}` : undefined }}
      />
    </div>
  );
}

/** Anillo de progreso para un único porcentaje. */
export function ProgressRing({
  value,
  size = 132,
  stroke = 10,
  children,
  color = 'var(--accent)',
}: {
  value: number;
  size?: number;
  stroke?: number;
  children?: ReactNode;
  color?: string;
}) {
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="progressbar" aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--chart-track)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v)}
          style={{ transition: 'stroke-dashoffset 900ms cubic-bezier(0.16, 1, 0.3, 1)', filter: `drop-shadow(0 0 6px color-mix(in srgb, ${color} 45%, transparent))` }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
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
                className="relative flex h-full min-w-[3px] items-center overflow-hidden rounded-[4px] transition-[width] duration-700 ease-out"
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
