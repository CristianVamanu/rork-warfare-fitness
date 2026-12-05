'use client';
export const dynamic = 'force-dynamic';

import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { AppBackground } from '@/components/ui/AppBackground';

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

  return (
    <div className="relative isolate min-h-[100dvh] bg-background flex items-center justify-center px-4 overflow-hidden">
      {/* The same ground as Home: the app's own grid and glow, with the warm
          wash the app paints behind every screen's header. The sign-in
          screen used to have a look of its own, so signing in felt like
          moving between two products. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <AppBackground />
        <div className="absolute inset-x-0 top-0 h-[340px]" style={{ background: 'radial-gradient(90% 55% at 50% -8%, rgba(var(--accent-rgb) / 0.26), rgba(var(--accent-rgb) / 0) 70%)' }} />
      </div>
      <div className="relative w-full max-w-sm">{children}</div>
    </div>
  );
}
