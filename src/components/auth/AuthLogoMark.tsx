'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ChevronLeft } from 'lucide-react';

/**
 * The top of every auth screen, in the same light style as the intro and
 * the quiz: a round back button, the logo, then the page's heading and one
 * line under it.
 *
 * The back button is the way out. A person who tapped "Sign In" on the
 * intro had no way back to it short of closing the app; in the phone apps
 * it returns to the intro, on the web to the home page. A page can name its
 * own target (reset-password goes back to sign-in).
 */
export function AuthLogoMark({
  title,
  subtitle,
  backHref,
}: {
  title: string;
  subtitle?: string;
  /** Where the back button leads. Default: the intro in the apps, the home page on the web. */
  backHref?: string;
  /** Accepted so callers of the older mark can switch without edits. */
  eager?: boolean;
  logoIsTitle?: boolean;
}) {
  // Decided after mount: the server cannot know which shell is asking.
  const [inApp, setInApp] = useState(false);
  useEffect(() => { setInApp(navigator.userAgent.includes('WarfareFitnessNative')); }, []);
  const back = backHref ?? (inApp ? '/welcome' : '/');
  return (
    <div className="mb-6">
      <div className="flex items-center justify-between h-11">
        <Link href={back} prefetch aria-label="Back" data-testid="auth-back"
          className="w-11 h-11 -ml-1 rounded-full flex items-center justify-center active:opacity-60"
          style={{ background: 'var(--surface)', border: '1px solid var(--border-subtle)', color: 'var(--foreground)', boxShadow: '0 6px 16px -12px rgba(120,80,20,0.5)' }}>
          <ChevronLeft className="w-6 h-6" />
        </Link>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo-wf-light.webp" alt="Warfare Fitness" className="h-[20px] w-auto" />
        <span className="w-10" aria-hidden />
      </div>
      <h1 className="mt-7 text-[30px] leading-[1.1] font-extrabold tracking-tight text-balance" style={{ color: 'var(--foreground)' }}>{title}</h1>
      {subtitle && <p className="mt-2.5 text-[15.5px] leading-snug" style={{ color: 'var(--text-secondary)' }}>{subtitle}</p>}
    </div>
  );
}
