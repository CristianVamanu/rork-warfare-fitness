'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Palette, X } from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';
import { THEMES, type ThemeDef } from '@/lib/themes';

/** One theme as a small phone-like preview: its background, a card, an accent bar and button. */
function Preview({ t }: { t: ThemeDef }) {
  const [bg, card, accent] = t.swatch;
  const ink = t.mode === 'light' ? 'rgba(0,0,0,.18)' : 'rgba(255,255,255,.22)';
  return (
    <span className="block w-full aspect-[4/3] rounded-xl overflow-hidden relative" style={{ background: bg, boxShadow: `inset 0 0 0 1px ${ink}` }}>
      <span className="absolute left-[10%] top-[12%] h-[9%] w-[42%] rounded-full" style={{ background: ink }} />
      <span className="absolute left-[10%] right-[10%] top-[30%] h-[38%] rounded-lg" style={{ background: card, boxShadow: `inset 0 0 0 1px ${ink}` }}>
        <span className="absolute left-[8%] top-[22%] w-[26%] aspect-square rounded-full" style={{ background: accent }} />
        <span className="absolute right-[8%] bottom-[18%] h-[26%] w-[46%] rounded-full" style={{ background: accent }} />
      </span>
      <span className="absolute left-[10%] right-[10%] bottom-[10%] h-[10%] rounded-full" style={{ background: card, boxShadow: `inset 0 0 0 1px ${ink}` }} />
    </span>
  );
}

/** The eight themes as a grid. Picking one applies it at once, everywhere, and saves it. */
export function ThemeGrid({ onPick, cols = 2 }: { onPick?: () => void; cols?: 2 | 4 }) {
  const { theme, setTheme } = useTheme();
  return (
    <div className={`grid gap-2.5 ${cols === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2'}`} role="radiogroup" aria-label="App theme">
      {THEMES.map((t) => {
        const on = t.id === theme;
        return (
          <button key={t.id} type="button" role="radio" aria-checked={on} onClick={() => { setTheme(t.id); onPick?.(); }}
            className={`relative text-left rounded-2xl p-2 border transition-colors ${on ? 'border-accent bg-accent/10' : 'border-border hover:bg-[var(--hover-overlay)]'}`}>
            <Preview t={t} />
            <span className="flex items-center gap-1.5 mt-2 px-0.5">
              <span className="flex -space-x-1" aria-hidden>
                {t.swatch.slice(1).concat(t.swatch[0]).map((c, i) => <span key={i} className="w-3 h-3 rounded-full" style={{ background: c, boxShadow: '0 0 0 1.5px var(--surface)' }} />)}
              </span>
              <span className="text-[12.5px] font-bold text-white truncate">{t.name}</span>
            </span>
            {on && <span className="absolute top-3 right-3 w-6 h-6 rounded-full bg-accent text-black flex items-center justify-center shadow"><Check className="w-3.5 h-3.5" strokeWidth={3} /></span>}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The header's theme button. Desktop: a popover under the button. Phone: a
 * bottom sheet. Both use ThemeGrid, which uses the one theme state that
 * Profile → Appearance uses too.
 */
export function ThemeSwitcherButton({ className = '', iconClass = 'w-[19px] h-[19px]' }: { className?: string; iconClass?: string }) {
  const [open, setOpen] = useState(false);
  const [wide, setWide] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState({ top: 0, right: 0 });
  useEffect(() => {
    if (!open) return;
    const mq = window.matchMedia('(min-width: 768px)'); setWide(mq.matches);
    const r = btn.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 10, right: Math.max(12, window.innerWidth - r.right) });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  return (
    <>
      <button ref={btn} data-tour="theme" type="button" onClick={() => setOpen((v) => !v)} aria-label="Change theme" title="Theme" aria-haspopup="dialog" aria-expanded={open} className={className}>
        <Palette className={iconClass} strokeWidth={1.75} />
      </button>
      {open && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[200]" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-[var(--overlay)] md:bg-transparent" />
          <div role="dialog" aria-label="Choose a theme" onClick={(e) => e.stopPropagation()}
            className={wide
              ? 'absolute w-[440px] rounded-3xl p-4 bg-surface border border-border shadow-[var(--shadow-modal)]'
              : 'absolute inset-x-0 bottom-0 rounded-t-3xl p-4 pb-[calc(16px+env(safe-area-inset-bottom))] bg-surface border-t border-border shadow-[var(--shadow-modal)] max-h-[85vh] overflow-y-auto'}
            style={wide ? { top: pos.top, right: pos.right } : undefined}>
            <div className="flex items-center justify-between mb-3 px-1">
              <div>
                <p className="text-base font-black text-white">Theme</p>
                <p className="text-xs text-text-secondary">Changes the whole app. Saved to your account.</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="w-9 h-9 rounded-full flex items-center justify-center text-text-secondary hover:bg-[var(--hover-overlay)]"><X className="w-5 h-5" /></button>
            </div>
            <ThemeGrid cols={wide ? 4 : 2} />
          </div>
        </div>, document.body)}
    </>
  );
}
