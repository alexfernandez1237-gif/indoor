import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { arsCompact, formatDate } from '../../lib/format.ts';
import { ChartTooltip } from './ChartTooltip.tsx';
import type { PriceEntry } from '../../../shared/schemas.ts';

export function PriceChart({ entries }: { entries: PriceEntry[] }) {
  const data = entries.map((e, i) => ({ i, date: e.date, price: e.price }));
  return (
    <div className="h-40 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis
            dataKey="i"
            tickFormatter={(i: number) => formatDate(data[i]?.date).replace(/ \d{4}$/, '')}
            tick={{ fill: 'var(--chart-axis)', fontSize: 11 }}
            axisLine={{ stroke: 'var(--border-strong)' }}
            tickLine={false}
            minTickGap={24}
          />
          <YAxis
            tickFormatter={arsCompact}
            tick={{ fill: 'var(--chart-axis)', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={64}
            domain={['auto', 'auto']}
          />
          <Tooltip
            content={<ChartTooltip labelFormatter={(i) => formatDate(data[Number(i)]?.date)} />}
            cursor={{ stroke: 'var(--border-strong)' }}
          />
          <Line
            type="monotone"
            dataKey="price"
            name="Precio"
            stroke="var(--chart-1)"
            strokeWidth={2}
            dot={{ r: 4, fill: 'var(--chart-1)', stroke: 'var(--surface)', strokeWidth: 2 }}
            activeDot={{ r: 5, fill: 'var(--chart-1)', stroke: 'var(--surface)', strokeWidth: 2 }}
            isAnimationActive
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
