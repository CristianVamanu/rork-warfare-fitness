'use client';
export const dynamic = 'force-dynamic';

import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { PublicLightScope } from '@/contexts/ThemeContext';

/**
 * Firebase's email-action handler must run for SIGNED-IN users too — email
 * verification is the whole point of it, and by then the member already has a
 * session. Bouncing them to /dashboard like every other auth page would mean
 * clicking "confirm your email" silently did nothing at all, and the account
 * stayed unverified with no explanation anywhere.
 */
const RUNS_WHILE_SIGNED_IN = ['/auth/action'];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const allowSignedIn = RUNS_WHILE_SIGNED_IN.some((p) => pathname === p || pathname.startsWith(p + '/'));

  useEffect(() => {
    if (!loading && user && !allowSignedIn) {
      // window.location rather than useSearchParams: this is a layout, and
      // the hook would force a Suspense boundary around every auth page.
      const next = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('next') : null;
      router.replace(next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard');
    }
  }, [user, loading, router, allowSignedIn]);

  // No loading screen here: it showed for about a second and then swapped
  // to the form, which read as a flash. The form renders straight away;
  // someone who turns out to be signed in is sent on by the effect above.
  if (user && !allowSignedIn) return null;

  // The app's home screen, in a phone, under the form on the short pages.
  // Not on the long register form, where there is no room for it.
  const showPhone = pathname === '/login' || pathname === '/forgot-password';

  return (
    // Same light look as the intro and the quiz (PublicLightScope): cream
    // ground, content from the top, nothing behind the form but the page.
    <div className="min-h-[100dvh] flex flex-col overflow-hidden" style={{ background: 'var(--background)' }}>
      <PublicLightScope />
      <div className="flex-shrink-0 w-full max-w-sm mx-auto px-5 pt-[max(1rem,env(safe-area-inset-top))]">{children}</div>
      {showPhone ? (
        <div aria-hidden className="auth-peek relative flex-1 min-h-0 mt-8 overflow-hidden">
          <div className="intro-phone absolute left-1/2 top-0 -translate-x-1/2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/landing/app-home.webp" alt="" width={900} height={1863} className="block w-full h-auto" loading="lazy" decoding="async" />
          </div>
          <div className="absolute inset-x-0 bottom-0 h-24 pointer-events-none" style={{ background: 'linear-gradient(180deg, transparent, var(--background) 88%)' }} />
        </div>
      ) : <div className="h-8 flex-shrink-0" />}
    </div>
  );
}
