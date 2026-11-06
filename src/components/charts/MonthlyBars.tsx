import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { arsCompact, monthLong, monthShort } from '../../lib/format.ts';
import { ChartTooltip } from './ChartTooltip.tsx';
import type { MonthAmount } from '../../../shared/calc.ts';

export function MonthlyBars({ data, height = 200 }: { data: MonthAmount[]; height?: number }) {
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis
            dataKey="key"
            tickFormatter={monthShort}
            tick={{ fill: 'var(--chart-axis)', fontSize: 11 }}
            axisLine={{ stroke: 'var(--border-strong)' }}
            tickLine={false}
            interval="preserveStartEnd"
          />
          <YAxis tickFormatter={arsCompact} tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} axisLine={false} tickLine={false} width={60} allowDecimals={false} />
          <Tooltip content={<ChartTooltip labelFormatter={(l) => monthLong(String(l))} />} cursor={{ fill: 'var(--surface-2)' }} />
          <Bar dataKey="amount" name="Gasto" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={22} animationDuration={500} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
