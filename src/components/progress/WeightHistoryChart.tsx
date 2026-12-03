'use client';

import TrendChart from '@/components/progress/TrendChart';

/** Logged body weight over time, in the member's unit. */
export default function WeightHistoryChart({ data, unit }: { data: { date: string; weightKg: number }[]; unit: 'kg' | 'lbs' }) {
  const pts = data.map((d) => ({ t: Date.parse(d.date), v: unit === 'lbs' ? Math.round(d.weightKg * 2.20462 * 10) / 10 : d.weightKg })).filter((d) => Number.isFinite(d.t)).sort((a, b) => a.t - b.t);
  if (pts.length < 2) return null;
  const vs = pts.map((p) => p.v);
  return <TrendChart data={pts} label="Body weight" domain={[Math.floor(Math.min(...vs) - 2), Math.ceil(Math.max(...vs) + 2)]} show={(v) => `${v} ${unit}`} />;
}
