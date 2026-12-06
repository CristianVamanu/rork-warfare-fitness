'use client';
export const dynamic = 'force-dynamic';

import { useEffect, useState } from 'react';
import { signOut } from '@/lib/auth';
import { useRouter, usePathname } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { getMembershipConfig } from '@/lib/firestore';
import { HeaderDataProvider } from '@/contexts/HeaderDataContext';
import { BottomNav } from '@/components/layout/BottomNav';
import { DesktopSidebar } from '@/components/layout/DesktopSidebar';
import { WorkoutOutboxFlusher } from '@/components/workout/WorkoutOutboxFlusher';
import { BrandSplash } from '@/components/ui/BrandSplash';
import { PwaInstallBanner } from '@/components/ui/PwaInstallBanner';
import { MembershipGuard } from '@/components/ui/MembershipGuard';
import { WelcomeVideo } from '@/components/ui/WelcomeVideo';
import { RateAppPrompt } from '@/components/ui/RateAppPrompt';
import { VerifyEmailNotice } from '@/components/ui/VerifyEmailNotice';
import { SetPasswordPrompt } from '@/components/ui/SetPasswordPrompt';
import { AppThemeScope } from '@/contexts/ThemeContext';
import { AppBackground } from '@/components/ui/AppBackground';
import { ChatDrawer } from '@/components/chat/ChatDrawer';
import { NativePushListener } from '@/components/app/NativePushListener';
import { AppTour } from '@/components/app/AppTour';
import { HealthAutoSync } from '@/components/app/HealthAutoSync';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, profile, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  // Kick the membership config off NOW, in parallel with auth and the
  // profile, instead of when MembershipGuard mounts — which is only after
  // both of those have already resolved. Three network round trips were
  // running one after another before the app drew anything; this makes the
  // third overlap the first two. getMembershipConfig dedupes in flight and
  // caches, so the guard's own call gets this same promise.
  useEffect(() => { void getMembershipConfig().catch(() => {}); }, []);

  // Partner attribution safety net: a visitor who arrived through a partner
  // link but created the account on /register (not onboarding) still has the
  // httpOnly cookie; the server attaches it here. Once per tab session — the
  // route is a cheap no-op without a cookie, and refuses anything already
  // locked, so calling it again is harmless either way.
  useEffect(() => {
    if (!user) return;
    try { if (sessionStorage.getItem('wf:partner-attach') === user.uid) return; } catch { /* private mode */ }
    (async () => {
      try {
        const { getIdToken } = await import('firebase/auth');
        const token = await getIdToken(user);
        await fetch('/api/partner/attach', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: '{}' });
        try { sessionStorage.setItem('wf:partner-attach', user.uid); } catch { /* ignore */ }
      } catch { /* silent: attribution must never affect the app */ }
    })();
  }, [user]);

  // If the profile document never arrives (rules rejected its creation, an
  // offline first login, a listener stuck on permission-denied), this layout
  // used to show a spinner forever with no message and no way out short of
  // clearing site data. After a bounded wait, say so and offer sign-out.
  const [profileStalled, setProfileStalled] = useState(false);
  useEffect(() => {
    if (loading || !user || profile !== null) { setProfileStalled(false); return; }
    const t = setTimeout(() => setProfileStalled(true), 15_000);
    return () => clearTimeout(t);
  }, [loading, user, profile]);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      // In the phone apps a signed-out person gets the introduction, which
      // says what the app is and leads to sign-up or sign-in. On the web the
      // landing page does that job, so the browser goes to the sign-in form.
      const inApp = typeof navigator !== 'undefined' && navigator.userAgent.includes('WarfareFitnessNative');
      router.replace(inApp ? '/welcome' : '/login');
      return;
    }
    // Redirect new users to onboarding when flag is explicitly false. /onboarding
    // lives outside this route group entirely (it's reachable before signup),
    // so landing here always means leaving this layout, not looping within it.
    // Admins and trainers skip onboarding — they manage the platform.
    // undefined = existing user created before this feature → skip gate.
    if (profile?.banned && pathname !== '/banned') {
      router.replace('/banned');
      return;
    }
    // A code was just issued at login and hasn't been verified yet — block
    // every other route until it is (or a fresh code is requested and
    // verified), not just whichever screen initiated the check. Without
    // this a signed-in-but-unverified session could reach real data just
    // by navigating directly to another URL instead of following the
    // redirect the login page already gave it.
    if (profile?.twoFactorPendingSince && pathname !== '/verify-2fa') {
      router.replace('/verify-2fa');
      return;
    }
    if (
      profile &&
      profile.role !== 'admin' &&
      profile.role !== 'trainer' &&
      profile.onboardingComplete === false
    ) {
      router.replace('/onboarding');
    }
  }, [user, profile, loading, router, pathname]);

  // Every hold in this layout is the brand splash, not a bare spinner. A
  // member refreshing the dashboard sat on an orange ring while auth
  // restored; the landing already shows them the burning logo with a live
  // progress line for the same wait, and the two should not look like
  // different apps.
  if (loading) return <BrandSplash />;
  if (!user) return null;

  if (profile === null) {
    if (!profileStalled) return <BrandSplash />;
    return (
      <div className="min-h-screen flex items-center justify-center px-6 text-center">
        <div className="max-w-sm space-y-3">
          <p className="text-white font-semibold">We couldn&apos;t load your profile</p>
          <p className="text-sm text-text-secondary">Check your connection and try again. If it keeps happening, sign out and back in.</p>
          <div className="flex gap-2 justify-center">
            <button type="button" onClick={() => window.location.reload()} className="px-4 py-2 rounded-xl bg-accent text-black font-semibold text-sm">Retry</button>
            <button type="button" onClick={() => { signOut().catch(() => {}); router.replace('/login'); }} className="px-4 py-2 rounded-xl border border-white/10 text-white text-sm">Sign out</button>
          </div>
        </div>
      </div>
    );
  }

  // Mirrors the redirect effect's own conditions above — without this, the
  // effect only fires AFTER commit, but React already committed `children`
  // (e.g. the dashboard page) in that same render, and a child's own
  // effects run BEFORE its parent's. That let a still-pending page's data
  // fetches (getTodayMeals, getUserWorkouts, etc.) fire and get correctly
  // denied by firestore.rules' notTfaPending()/banned checks a beat before
  // the redirect actually happened — a real race, seen live as a burst of
  // "Missing or insufficient permissions" errors right before landing on
  // /verify-2fa or /banned. Blocking the render here instead means the
  // gated page's own effects never mount in the first place.
  if (profile.banned && pathname !== '/banned') return <BrandSplash />;
  if (profile.twoFactorPendingSince && pathname !== '/verify-2fa') return <BrandSplash />;

  const hideNav = pathname === '/banned' || pathname === '/verify-2fa';
  // The workout session and channel chats hide the app navigation (their own
  // bar sits at the bottom). Challenge rooms show it until the member has a
  // message box there; globals.css hides it whenever a .chat-dock is on screen.
  const isChannelChat = /^\/community\/(?!challenges$|prs$|challenges\/)[^/]+$/.test(pathname);
  const showNav = !hideNav && !pathname.startsWith('/training/session') && !isChannelChat;

  return (
    // No bg-background here — redundant with <body>'s own background-color
    // (same var(--background) token), which is all that's needed as the
    // fallback base paint before/around AppBackground's fixed decorative
    // layer underneath.
    <div className={`min-h-screen wf-shell${showNav ? ' has-side' : ''}`}>
      <AppBackground />
      {showNav && <DesktopSidebar />}
      <HeaderDataProvider>
        {/* Inside the app shell: the member's theme preference may show.
            Unmounts on navigation to any public page, which goes dark. */}
        <AppThemeScope />
        <NativePushListener />
        {/* Not on the workout screen: it is built to fill exactly one screen,
            and a banner above it pushed it down so the whole page scrolled. */}
        {!hideNav && !pathname.startsWith('/training/session') && <VerifyEmailNotice variant="banner" />}
        <WorkoutOutboxFlusher />
        {!hideNav && <ChatDrawer />}
        <main data-wide={pathname === '/dashboard' ? '' : undefined} data-chat={isChannelChat ? '' : undefined} className="wf-app-main pb-24 max-w-lg md:max-w-2xl lg:max-w-4xl mx-auto relative">
          {/* The warm wash behind every screen's header. Painted once here
              rather than per page, so a page cannot forget it or double it. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-[340px]"
            style={{ background: 'radial-gradient(90% 55% at 50% -8%, rgba(var(--accent-rgb) / 0.26), rgba(var(--accent-rgb) / 0) 70%)' }}
          />
          <div className="relative">
            <MembershipGuard pathname={pathname}>{children}</MembershipGuard>
          </div>
        </main>
      </HeaderDataProvider>
      {/* Outside MembershipGuard on purpose: it only ever opens for someone
          who already has access, and mounting it inside would tie it to
          whichever page happens to be rendered. */}
      <WelcomeVideo />
      {/* Quick sign-up asks for the password here, after the offer (lib/passwordSetup). */}
      <SetPasswordPrompt />
      <RateAppPrompt />
      <AppTour ready={!!profile} />
      {/* Health data is read on opening the app from any screen, not only Home (phone apps only). */}
      <HealthAutoSync />
      {/* The workout session has its own fixed action bar; the nav's raised
          centre button would sit on top of it. */}
      {/* Channel and challenge rooms are chat screens: their message bar takes the nav's place. */}
      {showNav && <BottomNav />}
      {!hideNav && <PwaInstallBanner />}
    </div>
  );
}
