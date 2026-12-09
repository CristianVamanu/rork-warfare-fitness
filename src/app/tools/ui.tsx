'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { PUBLIC_TOOLS } from '@/lib/publicTools';

export const FIELD = 'w-full bg-black/40 border border-white/12 rounded-xl px-3.5 py-3 text-base text-white tabular-nums placeholder:text-text-tertiary focus:outline-none focus:border-accent/60 focus:ring-2 focus:ring-accent/20';
export const CARD = 'rounded-2xl border border-white/10 bg-white/[0.03] p-5 sm:p-6';

export const num = (s: string) => {
  const n = parseFloat(s.replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};

export function Label({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return <label htmlFor={htmlFor} className="block text-[11px] font-bold uppercase tracking-[0.12em] text-text-tertiary mb-1.5">{children}</label>;
}

export function NumField({ id, label, value, onChange, placeholder, suffix }: {
  id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string; suffix?: string;
}) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <input id={id} inputMode="decimal" autoComplete="off" value={value} placeholder={placeholder}
          onChange={(e) => onChange(e.target.value.replace(/[^0-9.,]/g, '').slice(0, 6))} className={FIELD} />
        {suffix && <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-text-tertiary pointer-events-none">{suffix}</span>}
      </div>
    </div>
  );
}

export function Segmented<T extends string>({ label, value, onChange, options }: {
  label: string; value: T; onChange: (v: T) => void; options: Array<{ value: T; label: string }>;
}) {
  return (
    <div>
      <Label>{label}</Label>
      <div role="radiogroup" aria-label={label} className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
            className={`py-3 px-2 rounded-xl text-sm font-bold border transition-colors ${value === o.value ? 'bg-accent text-black border-accent' : 'bg-black/40 text-text-secondary border-white/12 hover:text-white'}`}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Cta({ href = '/onboarding', children }: { href?: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="mt-5 w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-xl bg-accent text-black font-extrabold text-[15px] active:scale-[0.99] transition-transform">
      {children} <ArrowRight className="w-4 h-4" />
    </Link>
  );
}

export function MoreTools({ current }: { current: string }) {
  return (
    <div className="mt-12">
      <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-text-tertiary mb-3">More free tools</p>
      <div className="grid sm:grid-cols-2 gap-3">
        {PUBLIC_TOOLS.filter((t) => t.slug !== current).map((t) => (
          <Link key={t.slug} href={`/tools/${t.slug}`} className="rounded-xl border border-white/10 bg-white/[0.03] p-4 hover:border-accent/50 transition-colors">
            <p className="text-sm font-bold text-white">{t.name}</p>
            <p className="text-xs text-text-secondary mt-1 leading-relaxed">{t.blurb}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}

export function Prose({ children }: { children: React.ReactNode }) {
  return <div className="mt-12 space-y-4 text-sm text-text-secondary leading-relaxed [&_h2]:text-xl [&_h2]:font-black [&_h2]:text-white [&_h2]:tracking-tight [&_h2]:pt-4 [&_strong]:text-white">{children}</div>;
}

export function Hero({ kicker, title, children }: { kicker: string; title: string; children: React.ReactNode }) {
  return (
    <div className="mb-8">
      <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-accent">{kicker}</p>
      <h1 className="text-4xl sm:text-5xl font-black text-white tracking-tight mt-3 leading-[1.05]">{title}</h1>
      <p className="text-base text-text-secondary mt-4 max-w-xl leading-relaxed">{children}</p>
    </div>
  );
}
