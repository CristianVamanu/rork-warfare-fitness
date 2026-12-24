'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Menu, X } from 'lucide-react';
import { funnelHit } from '@/lib/funnel';
import s from './slash.module.css';

const LINKS = [['Programs', '/programs'], ['Challenges', '/challenges'], ['Ripz', '/ripz'], ['Standards', '/standards'], ['Calculators', '/tools']];

export const Arrow = () => <svg viewBox="0 0 13 12" aria-hidden><path d="M1 6h11M7 1l5 5-5 5" /></svg>;

/** The menu on the slash pages, sitting straight on the artwork like the homepage's. */
export function SlashNav({ here, appName }: { here: string; appName: string }) {
  const [open, setOpen] = useState(false);
  // Every public page counts as a visit, once per session.
  useEffect(() => { funnelHit('visit'); }, []);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open]);
  const links = LINKS.map(([t, h]) => <Link key={h} href={h} aria-current={h === here ? 'page' : undefined} onClick={() => setOpen(false)}>{t}</Link>);
  return (
    <nav className={s.nav} aria-label="Main">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <Link href="/"><img src="/brand/logo-wf.webp" alt={appName} width={920} height={155} /></Link>
      <div>
        {links}
        <Link href="/login" className={s.login}>Sign in</Link>
        <Link href="/onboarding" className={s.cta}>Get Started <Arrow /></Link>
      </div>
      <button type="button" className={s.burger} aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? <X aria-hidden /> : <Menu aria-hidden />}</button>
      {open && <section className={s.sheet}><Link href="/">Home</Link>{links}<Link href="/partners">Partners</Link><Link href="/login">Sign in</Link><Link href="/onboarding" className={s.cta}>Get Started <Arrow /></Link></section>}
    </nav>
  );
}
