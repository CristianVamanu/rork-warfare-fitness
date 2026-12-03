'use client';

import { AreaChart, Area, XAxis, YAxis, CartesianGrid, ResponsiveContainer, Tooltip } from 'recharts';

/** The big line on Progress → Analytics. Colours come from the theme. */
export default function TrendChart({ data, label }: { data: { t: number; v: number }[]; label: string }) {
  const fmt = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return (
    <ResponsiveContainer width="100%" height={190}>
      <AreaChart data={data} margin={{ top: 10, right: 8, left: -22, bottom: 0 }}>
        <defs>
          <linearGradient id="wfTrendFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.45} />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="rgb(var(--accent-rgb) / 0.14)" vertical={false} />
        <XAxis dataKey="t" tickFormatter={fmt} tick={{ fill: 'var(--text-tertiary)', fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={40} />
        <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tick={{ fill: 'var(--text-tertiary)', fontSize: 10 }} axisLine={false} tickLine={false} />
        <Tooltip
          cursor={{ stroke: 'rgb(var(--accent-rgb) / 0.5)', strokeDasharray: '3 3' }}
          contentStyle={{ background: 'var(--surface)', color: 'var(--foreground)', border: '1px solid rgb(var(--accent-rgb) / 0.4)', borderRadius: 12, fontSize: 12 }}
          labelFormatter={(t) => new Date(Number(t)).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
          formatter={(v: number) => [`${v} / 100`, label]}
        />
        <Area type="monotone" dataKey="v" stroke="var(--accent)" strokeWidth={2.5} fill="url(#wfTrendFill)" animationDuration={500}
          dot={{ r: 3, fill: 'var(--accent)', stroke: 'var(--surface)', strokeWidth: 1.5 }} activeDot={{ r: 6, fill: 'var(--accent)', stroke: 'var(--foreground)', strokeWidth: 2 }}
          style={{ filter: 'drop-shadow(0 0 6px rgb(var(--accent-rgb) / 0.6))' }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}
