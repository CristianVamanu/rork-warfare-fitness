'use client';

import { useId, useState } from 'react';

export interface ChartPoint { x: number; y: number; label: string }
export interface ChartMarker { x: number; label: string }

/**
 * A small time-series line chart. Hover, tap or use the arrow keys to read a
 * point; the selected point's text is announced. Markers are dashed vertical
 * lines (used for a change of scoring standards). A table of the same data
 * sits under the chart for anyone who prefers rows.
 */
export function LineChart({ points, markers = [], title, color = 'var(--accent)', unit = '' }: { points: ChartPoint[]; markers?: ChartMarker[]; title: string; color?: string; unit?: string }) {
  const [sel, setSel] = useState<number | null>(null);
  const id = useId();
  if (points.length === 0) return <p className="text-sm text-text-secondary">Nothing recorded in this period.</p>;
  const W = 320, H = 130, P = { l: 34, r: 10, t: 10, b: 18 };
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), yLo = Math.min(...ys), yHi = Math.max(...ys);
  const pad = Math.max((yHi - yLo) * 0.15, yHi === yLo ? Math.max(1, Math.abs(yHi) * 0.05) : 0);
  const y0 = yLo - pad, y1 = yHi + pad;
  const px = (x: number) => (x1 === x0 ? (P.l + W - P.r) / 2 : P.l + ((x - x0) / (x1 - x0)) * (W - P.l - P.r));
  const py = (y: number) => P.t + (1 - (y - y0) / (y1 - y0)) * (H - P.t - P.b);
  const fmt = (v: number) => (Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10);
  const pick = (clientX: number, el: SVGSVGElement) => {
    const r = el.getBoundingClientRect(); const x = ((clientX - r.left) / r.width) * W;
    let best = 0; points.forEach((p, i) => { if (Math.abs(px(p.x) - x) < Math.abs(px(points[best].x) - x)) best = i; });
    setSel(best);
  };
  const s = sel !== null ? points[Math.min(sel, points.length - 1)] : null;
  return (
    <div>
      <p className="text-xs text-text-secondary min-h-[1.25rem]" aria-live="polite">{s ? s.label : `${title}: ${points.length} ${points.length === 1 ? 'entry' : 'entries'}. Tap the chart to read one.`}</p>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full touch-pan-y select-none" role="img" aria-label={title} aria-describedby={id} tabIndex={0}
        onPointerDown={(e) => pick(e.clientX, e.currentTarget)} onPointerMove={(e) => { if (e.pointerType === 'mouse' || e.buttons) pick(e.clientX, e.currentTarget); }}
        onKeyDown={(e) => { if (e.key === 'ArrowRight') setSel((v) => Math.min(points.length - 1, (v ?? -1) + 1)); if (e.key === 'ArrowLeft') setSel((v) => Math.max(0, (v ?? points.length) - 1)); }}>
        {[y1 - pad, (y0 + y1) / 2, y0 + pad].map((v, i) => (
          <g key={i}><line x1={P.l} x2={W - P.r} y1={py(v)} y2={py(v)} stroke="currentColor" className="text-white/10" strokeWidth="1" />
            <text x={P.l - 5} y={py(v) + 3} textAnchor="end" className="fill-current text-text-tertiary" fontSize="9">{fmt(v)}</text></g>
        ))}
        {markers.filter((m) => m.x >= x0 && m.x <= x1).map((m, i) => (
          <g key={i}><line x1={px(m.x)} x2={px(m.x)} y1={P.t} y2={H - P.b} stroke="#8E8E98" strokeWidth="1" strokeDasharray="3 3" />
            <text x={px(m.x) + 3} y={P.t + 8} className="fill-current text-text-tertiary" fontSize="8">{m.label}</text></g>
        ))}
        {points.length > 1 && <polyline points={points.map((p) => `${px(p.x)},${py(p.y)}`).join(' ')} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
        {points.map((p, i) => <circle key={i} cx={px(p.x)} cy={py(p.y)} r={sel === i ? 5 : points.length > 40 ? 1.5 : 3} fill={color} stroke={sel === i ? '#fff' : 'none'} strokeWidth="1.5" />)}
        <text x={P.l} y={H - 4} className="fill-current text-text-tertiary" fontSize="9">{new Date(x0).toLocaleDateString()}</text>
        <text x={W - P.r} y={H - 4} textAnchor="end" className="fill-current text-text-tertiary" fontSize="9">{new Date(x1).toLocaleDateString()}</text>
      </svg>
      <details className="mt-1">
        <summary className="text-[11px] text-text-tertiary cursor-pointer">Show as a table</summary>
        <table id={id} className="w-full text-xs text-left mt-1">
          <thead><tr className="text-text-tertiary"><th className="py-1 font-semibold">Date</th><th className="py-1 font-semibold text-right">{title}{unit ? ` (${unit})` : ''}</th></tr></thead>
          <tbody>{[...points].reverse().slice(0, 60).map((p, i) => <tr key={i} className="border-t border-white/5 text-white"><td className="py-1">{new Date(p.x).toLocaleDateString()}</td><td className="py-1 text-right tabular-nums">{fmt(p.y)}</td></tr>)}</tbody>
        </table>
      </details>
    </div>
  );
}
