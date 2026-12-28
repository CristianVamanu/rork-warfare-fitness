import s from './nutrition.module.css';

/** A progress ring with a lit rim, as on the nutrition screen. */
export function GlowRing({ value, size, stroke, color, halo = false, children }: {
  value: number; size: number; stroke: number; color: string; halo?: boolean; children?: React.ReactNode;
}) {
  const pct = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const pad = halo ? 7 : 1;
  const r = size / 2 - pad - stroke / 2;
  const c = 2 * Math.PI * r;
  const mid = size / 2;
  return (
    <div className="relative flex-none" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="block overflow-visible" aria-hidden>
        {halo && <circle cx={mid} cy={mid} r={mid - 1} fill="none" stroke={color} strokeWidth="1" opacity=".28" />}
        <circle cx={mid} cy={mid} r={r} fill="none" stroke="var(--progress-track)" strokeWidth={stroke} />
        <circle cx={mid} cy={mid} r={r + stroke / 2} fill="none" stroke={color} strokeWidth="1" opacity=".5" />
        <circle cx={mid} cy={mid} r={r - stroke / 2} fill="none" stroke={color} strokeWidth=".8" opacity=".25" />
        {pct > 0 && (
          <circle
            cx={mid} cy={mid} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
            strokeDasharray={`${c * pct} ${c}`} transform={`rotate(-90 ${mid} ${mid})`} className={s.arc}
            style={{ filter: `drop-shadow(0 0 ${halo ? 6 : 4}px ${color})` }}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex items-center justify-center leading-none">{children}</div>
    </div>
  );
}
