'use client';

/**
 * The card used across Progress: rounded like the homepage, a thin edge and a
 * soft glow, all in the theme's accent (see .wf-hud in globals.css). With onClick
 * it is a button. `dark` keeps a black screen inside, for the holograms.
 */
export function Hud({ children, className = '', outerClassName = '', innerStyle, dark, dim, onClick, label, pressed, busy }: {
  children: React.ReactNode; className?: string; outerClassName?: string; innerStyle?: React.CSSProperties;
  dark?: boolean; dim?: boolean; onClick?: () => void; label?: string; pressed?: boolean; busy?: boolean;
}) {
  const inner = <span className={`wf-hud-in block relative ${dark ? 'wf-hud-dark wf-dark' : ''} ${className}`} style={innerStyle}>{children}</span>;
  const cls = `wf-hud-glow block ${dim ? 'wf-hud-dim' : ''} ${outerClassName}`;
  return onClick
    ? <button type="button" onClick={onClick} aria-label={label} aria-pressed={pressed} className={`${cls} w-full text-left active:scale-[0.98] transition-transform`}><span className="wf-hud block h-full">{inner}</span></button>
    : <div className={cls} aria-busy={busy}><div className="wf-hud h-full">{inner}</div></div>;
}
