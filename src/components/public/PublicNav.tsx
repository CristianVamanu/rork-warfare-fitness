'use client';

/**
 * Navigation for the public, indexable pages.
 *
 * Programs is a DROPDOWN rather than a row of links. There are eleven of them
 * and the number grows every time an admin publishes one — putting them in the
 * header directly would wrap the bar on desktop and bury Sign In on mobile.
 * The dropdown keeps one item in the bar however many programs exist.
 *
 * The links inside are real <Link>s, rendered in the markup rather than
 * fetched on hover, so a crawler following this nav finds every program page.
 * A dropdown that only exists after a JavaScript hover is invisible to search
 * — which would defeat the entire point of building these pages.
 */

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { ArrowLeft, ChevronDown, Menu, X as XIcon } from 'lucide-react';
import { funnelHit } from '@/lib/funnel';

interface Props {
  programs: { name: string; slug: string }[];
  /** Admin-configured branding, passed from the server so it renders on first paint. */
  logoUrl?: string | null;
  appName?: string;
  /** The page above this one: a back arrow in front of the logo. */
  back?: { href: string; label: string };
}

export function PublicNav({ programs, logoUrl, appName = 'Warfare Fitness', back }: Props) {
  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  // The program list used to spill out under "All Programs" on the phone,
  // thirteen rows before Sign In was even visible. Folded now:
  // the row is a disclosure, tapping it reveals the programs.
  const [mobilePrograms, setMobilePrograms] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Close on outside click and on Escape — a dropdown that can only be closed
  // by clicking the trigger again is the kind of thing that traps people on
  // touch devices, where there is no hover to fall out of.
  // Any public page is a visit, not just the home page: people reach the
  // quiz from Programs, Challenges and the quiz link itself, and counting
  // only '/' made "started the quiz" larger than "visited". Once per session.
  useEffect(() => { funnelHit('visit'); }, []);
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <nav className="max-w-5xl mx-auto px-5 py-5">
      <div className="flex items-center justify-between gap-4">
        {/* Same logo treatment as the landing page — these pages are often a
            visitor's FIRST contact with the brand, arriving from search rather
            than the homepage, so an unbranded header is the worst place to
            save a few bytes. */}
        <div className="flex items-center gap-3 shrink-0">
          {back && (
            <Link href={back.href} aria-label={back.label} className="flex items-center justify-center gap-2 h-11 min-w-11 lg:px-4 -my-2 rounded-full border border-white/30 bg-black/40 text-sm font-bold text-white hover:border-accent hover:text-accent transition-colors">
              <ArrowLeft aria-hidden className="w-5 h-5" />
              <span className="hidden lg:inline">{back.label}</span>
            </Link>
          )}
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo-wf.webp" alt={appName} width={920} height={155} className="w-auto" style={{ height: 26 }} />
          </Link>
        </div>

        <div className="hidden sm:flex items-center gap-6">
          <Link href="/" className={`${back ? 'hidden md:block ' : ''}text-sm font-medium text-text-secondary hover:text-white transition-colors`}>
            Home
          </Link>

          <div className="relative" ref={wrapRef}>
            <button
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-haspopup="true"
              className="flex items-center gap-1 text-sm font-medium text-text-secondary hover:text-white transition-colors"
            >
              Programs
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>

            {open && (
              <div className="absolute left-0 top-full mt-2 w-72 max-h-[70vh] overflow-y-auto rounded-2xl border border-white/10 bg-surface-elevated shadow-2xl p-2 z-50">
                <Link
                  href="/programs"
                  onClick={() => setOpen(false)}
                  className="block px-3 py-2 rounded-xl text-sm font-bold text-accent hover:bg-white/5"
                >
                  All Programs →
                </Link>
                <div className="h-px bg-white/10 my-2" />
                {programs.map((p) => (
                  <Link
                    key={p.slug}
                    href={`/programs/${p.slug}`}
                    onClick={() => setOpen(false)}
                    className="block px-3 py-2 rounded-xl text-sm text-text-secondary hover:text-white hover:bg-white/5 transition-colors"
                  >
                    {p.name}
                  </Link>
                ))}
              </div>
            )}
          </div>

          <Link href="/challenges" className="text-sm font-medium text-text-secondary hover:text-white transition-colors">
            Challenges
          </Link>
          <Link href="/partners" className="text-sm font-medium text-text-secondary hover:text-white transition-colors">
            Partners
          </Link>
          <Link href="/login" className="text-sm font-medium text-white hover:text-accent transition-colors">
            Sign In
          </Link>
        </div>

        <button
          onClick={() => setMobileOpen((v) => !v)}
          className="sm:hidden p-2 -mr-2 text-text-secondary hover:text-white transition-colors"
          aria-label="Toggle menu"
        >
          {mobileOpen ? <XIcon className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="sm:hidden flex flex-col gap-1 mt-4 pb-2 border-t border-white/10 pt-4">
          <Link href="/" className="text-sm font-medium text-text-secondary py-2.5">Home</Link>
          <button
            type="button"
            onClick={() => setMobilePrograms((v) => !v)}
            aria-expanded={mobilePrograms}
            className="flex items-center justify-between text-sm font-bold text-accent py-2.5 text-left"
          >
            All Programs
            <ChevronDown className={`w-4 h-4 transition-transform ${mobilePrograms ? 'rotate-180' : ''}`} />
          </button>
          {mobilePrograms && (
            <div className="flex flex-col gap-1 pl-3 border-l border-white/10 mb-1">
              <Link href="/programs" onClick={() => setMobileOpen(false)} className="text-sm text-white py-2">Browse all programs →</Link>
              {programs.map((p) => (
                <Link key={p.slug} href={`/programs/${p.slug}`} onClick={() => setMobileOpen(false)} className="text-sm text-text-secondary py-2">
                  {p.name}
                </Link>
              ))}
            </div>
          )}
          <Link href="/challenges" className="text-sm font-medium text-text-secondary py-2.5">Challenges</Link>
          <Link href="/partners" className="text-sm font-medium text-text-secondary py-2.5">Partners</Link>
          <Link href="/login" className="text-sm font-bold text-accent py-2.5">Sign In</Link>
        </div>
      )}
    </nav>
  );
}
