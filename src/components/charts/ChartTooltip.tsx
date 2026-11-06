import { ars } from '../../lib/format.ts';

interface Payload {
  name?: string;
  value?: number;
  color?: string;
  payload?: Record<string, unknown>;
}

/** Tooltip uniforme para todos los gráficos. */
export function ChartTooltip({
  active,
  payload,
  label,
  labelFormatter,
}: {
  active?: boolean;
  payload?: Payload[];
  label?: string | number;
  labelFormatter?: (label: string | number, payload?: Payload[]) => string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line-strong bg-surface-2 px-3 py-2 text-xs shadow-card">
      {label !== undefined && <div className="mb-1 text-fg-3">{labelFormatter ? labelFormatter(label, payload) : label}</div>}
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-2 text-fg">
          {payload.length > 1 && <span className="h-2 w-2 rounded-sm" style={{ background: p.color }} />}
          {payload.length > 1 && <span className="text-fg-2">{p.name}</span>}
          <span className="tabular font-semibold">{ars(Number(p.value ?? 0))}</span>
        </div>
      ))}
    </div>
  );
}
