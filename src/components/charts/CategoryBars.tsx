import { useState } from 'react';
import { ars, pct } from '../../lib/format.ts';
import { cn } from '../../lib/cn.ts';
import type { CategoryAmount } from '../../../shared/calc.ts';

/** Barras horizontales ordenadas (una sola serie, un solo color). */
export function CategoryBars({ data, max = 8, color = 'var(--chart-1)' }: { data: CategoryAmount[]; max?: number; color?: string }) {
  const [hover, setHover] = useState<string | null>(null);
  const top = data.slice(0, max);
  const rest = data.slice(max);
  const rows = rest.length
    ? [...top, { categoryId: 'rest', name: `Otras (${rest.length})`, color: '#71717a', amount: rest.reduce((a, r) => a + r.amount, 0), count: rest.reduce((a, r) => a + r.count, 0) }]
    : top;
  const total = data.reduce((a, r) => a + r.amount, 0);
  const peak = Math.max(...rows.map((r) => r.amount), 1);

  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li
          key={r.categoryId}
          className="group"
          onMouseEnter={() => setHover(r.categoryId)}
          onMouseLeave={() => setHover(null)}
          title={`${r.name}: ${ars(r.amount)} (${pct(r.amount / total)})`}
        >
          <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
            <span className="flex min-w-0 items-center gap-1.5 text-fg-2">
              <span className="truncate">{r.name}</span>
              <span className={cn('text-fg-3 transition-opacity', hover === r.categoryId ? 'opacity-100' : 'opacity-0')}>
                · {r.count} {r.count === 1 ? 'registro' : 'registros'} · {pct(r.amount / total)}
              </span>
            </span>
            <span className="tabular shrink-0 font-medium text-fg">{ars(r.amount)}</span>
          </div>
          <div className="h-2.5 w-full">
            <div
              className="h-full rounded-r-[4px] transition-[width,opacity] duration-700 ease-out"
              style={{ width: `${Math.max(1.5, (r.amount / peak) * 100)}%`, background: color, opacity: hover && hover !== r.categoryId ? 0.45 : 1 }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
