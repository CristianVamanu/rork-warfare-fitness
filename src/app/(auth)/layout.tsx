'use client';
export const dynamic = 'force-dynamic';

import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';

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
    <div className="relative isolate min-h-[100dvh] flex items-center justify-center px-4 py-6 overflow-hidden">
      {/* A dark gym behind the form, the photograph dimmed so the logo and
          the card stay the brightest things on the screen. The picture has
          its own gold streaks along the bottom edge; the fade keeps them and
          darkens the middle, where the card sits. One 100 KB image, painted
          once: no script, no animation. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[#080808]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/auth-gym.webp" alt="" className="absolute inset-0 w-full h-full object-cover object-bottom" fetchPriority="high" />
        <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(8,8,8,0.35) 0%, rgba(8,8,8,0.15) 22%, rgba(8,8,8,0.62) 52%, rgba(8,8,8,0.55) 82%, rgba(8,8,8,0.15) 100%)' }} />
      </div>
      <div className="relative w-full max-w-sm">{children}</div>
    </div>
  );
}
