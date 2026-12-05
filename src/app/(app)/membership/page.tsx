'use client';

/**
 * Membership, inside the app shell (bottom bar, side rail, the member's
 * theme), in the same style as Home. In the native apps it sells App Store /
 * Google Play subscriptions through RevenueCat (see src/lib/native/billing.ts);
 * without in-app purchases it is a neutral notice: no price and no link to an
 * outside checkout, as the store billing rules require.
 */
import { useEffect, useState } from 'react';
import { Crown, ShieldCheck, Sparkles } from 'lucide-react';
import { getMembershipConfig } from '@/lib/firestore';
import type { MembershipConfig } from '@/types';
import { useAuth } from '@/contexts/AuthContext';
import { Header } from '@/components/layout/Header';
import { hasActiveSubscription, isInFreeTrial, freeTrialEndsAt } from '@/lib/membership';
import { inAppPurchasesEnabled } from '@/lib/native/purchases';
import Link from 'next/link';
import { iosApp, nativeBillingBlocked } from '@/lib/native/billing';
import { PlayPaywall } from '@/components/ui/PlayPaywall';

const GLOW_CARD: React.CSSProperties = { border: '1px solid transparent', background: 'var(--hc-card-bg)', boxShadow: 'var(--hc-card-shadow)' };

export default function MembershipPage() {
  const { user, profile } = useAuth();
  const active = !!profile && hasActiveSubscription(profile);
  const [cfg, setCfg] = useState<MembershipConfig | null>(null);
  useEffect(() => { getMembershipConfig().then(setCfg).catch(() => {}); }, []);
  const trial = !!profile && !active && isInFreeTrial(cfg, profile.createdAt, profile.signupPlatform);
  const sellsInApp = !active && !!user && inAppPurchasesEnabled();
  // On the website the plans are on Profile; the apps sell here or not at all.
  const onWebsite = !nativeBillingBlocked();
  const m = profile?.membership as { source?: string; store?: string; inStoreTrial?: boolean; expiresAt?: unknown } | undefined;
  // Days left, for either kind of trial: the website's no-card one (counted
  // from the day the account was made) or the store's (ends when the first
  // payment is due).
  const storeTrial = active && m?.inStoreTrial === true;
  const toDate = (v: unknown): Date | null => {
    if (!v) return null;
    const d = (v as { toDate?: () => Date }).toDate?.() ?? new Date(v as string | number | Date);
    return d instanceof Date && !isNaN(d.getTime()) ? d : null;
  };
  const trialEnd = storeTrial ? toDate(m?.expiresAt) : trial ? freeTrialEndsAt(cfg, profile?.createdAt, profile?.signupPlatform) : null;
  const daysLeft = trialEnd ? Math.max(0, Math.ceil((trialEnd.getTime() - Date.now()) / 86_400_000)) : null;
  const trialLine = daysLeft == null ? null
    : `${daysLeft === 0 ? 'Ends today' : daysLeft === 1 ? '1 day left' : `${daysLeft} days left`} · ${storeTrial ? 'first payment' : 'trial ends'} ${trialEnd!.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;

  const line = active
    ? m?.source === 'google_play'
      ? (m.store === 'app_store' ? 'Billed through the App Store. Manage or cancel it in Settings → Apple Account → Subscriptions.' : 'Billed through Google Play. Manage or cancel it in Google Play → Subscriptions.')
      // The iPhone app never points at billing outside the App Store.
      : (iosApp() ? 'Every program and feature is open.' : 'Managed on the Warfare Fitness website, including plan changes and billing.')
    : sellsInApp
      ? 'Every program, the AI coach, nutrition tracking and your weekly report.'
      : onWebsite
        ? 'This part of Warfare Fitness is for members. Pick a plan to open it.'
        : 'This part of Warfare Fitness is for members. Membership isn’t available to buy in this app yet.';

  return (
    <div>
      <Header title="Membership" />
      <div className="px-4 pt-2 pb-6 space-y-4">
        {/* Hero: the same glowing card language as Home. */}
        <div className="relative overflow-hidden rounded-[22px] p-6 text-center wf-rise" style={GLOW_CARD}>
          <div aria-hidden className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[340px] h-[240px] rounded-full"
            style={{ background: 'radial-gradient(closest-side, rgb(var(--accent-rgb) / .35), transparent)' }} />
          <div className="relative mx-auto w-16 h-16 rounded-2xl flex items-center justify-center"
            style={{ background: 'linear-gradient(180deg, rgb(var(--accent-light-rgb) / .25), rgb(var(--accent-rgb) / .08))', border: '1px solid rgb(var(--accent-rgb) / .45)', boxShadow: '0 0 30px rgb(var(--accent-rgb) / .35)' }}>
            {active ? <ShieldCheck className="w-8 h-8 text-accent" /> : <Crown className="w-8 h-8 text-accent" />}
          </div>
          <p className="relative mt-4 text-[10px] font-bold tracking-[0.3em] uppercase text-accent">
            {storeTrial || trial ? 'Status · Free trial' : active ? 'Status · Active' : 'Warfare Fitness Pro'}
          </p>
          <h1 className="relative mt-1 text-[28px] leading-tight font-black text-white">
            {active ? 'Membership active' : sellsInApp ? 'Become a member' : 'Membership required'}
          </h1>
          {trialLine && <p className="relative mt-2 text-sm font-bold text-accent tabular-nums">{trialLine}</p>}
          <p className="relative mt-2 text-sm text-text-secondary leading-relaxed">{line}</p>
          {!active && !sellsInApp && onWebsite && (
            <Link href="/profile" data-testid="see-plans" className="relative mt-4 inline-flex items-center justify-center h-12 px-6 rounded-full bg-accent text-black font-black text-[15px]">See plans</Link>
          )}
          {sellsInApp && (
            <div className="relative mt-4 flex flex-wrap justify-center gap-2">
              {['Every program', 'AI coach', 'Nutrition', 'Weekly report'].map((c) => (
                <span key={c} className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold text-white"
                  style={{ background: 'rgb(var(--accent-rgb) / .10)', border: '1px solid rgb(var(--accent-rgb) / .35)' }}>
                  <Sparkles className="w-3 h-3 text-accent" /> {c}
                </span>
              ))}
            </div>
          )}
        </div>
        {sellsInApp && user && <PlayPaywall uid={user.uid} />}
      </div>
    </div>
  );
}
