'use client';

import { useState } from 'react';

/**
 * The big line on Progress → Analytics, drawn directly as SVG (no chart
 * library to load). Tap or drag across it to read a point's score and date.
 * Colours come from the theme.
 */
export default function TrendChart({ data, label, domain = [0, 100], show = (v) => `${v} / 100` }: { data: { t: number; v: number }[]; label: string; domain?: [number, number]; show?: (v: number) => string }) {
  const [sel, setSel] = useState<number | null>(null);
  const W = 340, H = 190, L = 30, R = 12, T = 14, B = 26;
  const n = data.length;
  if (n < 2) return <div className="h-[190px]" />;
  const x = (i: number) => L + (i / (n - 1)) * (W - L - R);
  const [lo, hi] = domain, span = Math.max(1e-6, hi - lo);
  const y = (v: number) => T + (1 - (Math.max(lo, Math.min(hi, v)) - lo) / span) * (H - T - B);
  const line = data.map((d, i) => `${i ? 'L' : 'M'} ${x(i).toFixed(1)} ${y(d.v).toFixed(1)}`).join(' ');
  const fmt = (t: number, year = false) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) });
  const pick = (clientX: number, el: SVGSVGElement) => {
    const r = el.getBoundingClientRect();
    const px = ((clientX - r.left) / r.width) * W;
    setSel(Math.max(0, Math.min(n - 1, Math.round(((px - L) / (W - L - R)) * (n - 1)))));
  };
  const s = sel !== null && sel < n ? sel : null;
  const tipX = s === null ? 0 : Math.max(L + 44, Math.min(W - R - 44, x(s)));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block touch-pan-y select-none" role="img"
      aria-label={`${label} score from ${fmt(data[0].t)} to ${fmt(data[n - 1].t)}: ${show(data[0].v)} to ${show(data[n - 1].v)}`}
      onPointerDown={(e) => pick(e.clientX, e.currentTarget)} onPointerMove={(e) => { if (e.pointerType === 'mouse' || e.buttons || e.pressure > 0) pick(e.clientX, e.currentTarget); }}>
      <defs>
        <linearGradient id="wfTrendFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.45" /><stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0, 0.25, 0.5, 0.75, 1].map((k) => lo + k * span).map((g, gi) => (
        <g key={g}>
          <line x1={L} x2={W - R} y1={y(g)} y2={y(g)} style={{ stroke: 'rgb(var(--accent-rgb) / 0.16)' }} strokeWidth="1" />
          {gi % 2 === 0 && <text x={L - 6} y={y(g) + 3} textAnchor="end" fontSize="9" style={{ fill: 'var(--text-tertiary)' }}>{g >= 1000 ? `${Math.round(g / 100) / 10}k` : Math.round(g)}</text>}
        </g>
      ))}
      {data.map((_, i) => <line key={i} x1={x(i)} x2={x(i)} y1={T} y2={H - B} style={{ stroke: 'rgb(var(--accent-rgb) / 0.07)' }} strokeWidth="1" />)}
      {[0, Math.floor((n - 1) / 2), n - 1].map((i) => <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} fontSize="9" style={{ fill: 'var(--text-tertiary)' }}>{fmt(data[i].t)}</text>)}
      <path key={`f${data[0].t}-${n}-${label}`} className="wf-trend-fade" d={`${line} L ${x(n - 1)} ${H - B} L ${x(0)} ${H - B} Z`} fill="url(#wfTrendFill)" />
      <path key={`l${data[0].t}-${n}-${label}`} className="wf-trend-draw" pathLength={1} d={line} fill="none" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round"
        style={{ stroke: 'var(--accent)', filter: 'drop-shadow(0 0 5px rgb(var(--accent-rgb) / 0.8))' }} />
      {data.map((d, i) => <circle key={i} cx={x(i)} cy={y(d.v)} r={s === i ? 5.5 : 3} style={{ fill: 'var(--accent)', stroke: s === i ? 'var(--foreground)' : 'var(--surface)', filter: 'drop-shadow(0 0 4px rgb(var(--accent-rgb) / 0.9))' }} strokeWidth="1.5" />)}
      {s !== null && (
        <g pointerEvents="none">
          <line x1={x(s)} x2={x(s)} y1={T} y2={H - B} strokeDasharray="3 3" style={{ stroke: 'rgb(var(--accent-rgb) / 0.6)' }} />
          <g transform={`translate(${tipX} ${Math.max(T + 2, y(data[s].v) - 44)})`}>
            <rect x="-44" y="0" width="88" height="34" rx="8" style={{ fill: 'var(--surface)', stroke: 'rgb(var(--accent-rgb) / 0.5)' }} />
            <text y="14" textAnchor="middle" fontSize="11" fontWeight="800" style={{ fill: 'var(--foreground)' }}>{show(data[s].v)}</text>
            <text y="27" textAnchor="middle" fontSize="9" style={{ fill: 'var(--text-tertiary)' }}>{fmt(data[s].t, true)}</text>
          </g>
        </g>
      )}
    </svg>
  );
}
