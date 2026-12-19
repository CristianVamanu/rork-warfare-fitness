'use client';
export const dynamic = 'force-dynamic';

import { useState, useEffect, useRef, Suspense } from 'react';
import { motion } from 'framer-motion';
import { Edit2, Camera, Dumbbell, Flame, Zap, Trophy, MessageSquare, Crown, CheckCircle, ExternalLink, Sun, Moon, ChevronRight, TrendingUp, LifeBuoy, Smartphone, Compass, Swords, CalendarCheck, Palette, Users, Medal } from 'lucide-react';
import Link from 'next/link';
import { HeroBadge, isHeroMember } from '@/components/ui/HeroBadge';
import { useSearchParams } from 'next/navigation';
import toast from 'react-hot-toast';
import { unblockUser } from '@/lib/moderation';
import { useAuth } from '@/contexts/AuthContext';
import {
  updateUserDoc, subscribeUserConversations, getMembershipConfig, getCoachingPlans, getMembershipPlans,
  submitCoachingApplication, getUserCoachingApplication,
} from '@/lib/firestore';
import { startCoachingCheckout, startPlanCheckout, openBillingPortal, confirmAndChangePlan } from '@/lib/checkout';
import { nativeBillingBlocked } from '@/lib/native/billing';
import { trackEvent } from '@/lib/analytics';
import { compressImage } from '@/lib/imageCompress';
import { uploadUserContent, resolveStorageProvider } from '@/lib/uploadVideo';
import { getSystemConfig } from '@/lib/firestore';
import { EquipmentGrid } from '@/components/ui/EquipmentGrid';
import { toggleEquipment, equipmentTier, equipmentLabel, isEquipmentItem, type EquipmentItem } from '@/lib/equipment';
import { isInFreeTrial, freeTrialEndsAt } from '@/lib/membership';
import { getActiveDiscountPercent, applyDiscount, getPlanBillingPeriods, kgToLbs } from '@/lib/utils';
import { useTheme } from '@/contexts/ThemeContext';
import { ThemeGrid } from '@/components/ui/ThemePicker';
import { themeById } from '@/lib/themes';
import { useRouter, usePathname } from 'next/navigation';
import { startAppTour } from '@/components/app/AppTour';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { getLevelTitle, xpToNextLevel } from '@/lib/xp';
import { QuestBadgeRow } from '@/components/ui/QuestBadgeRow';
import { ReferralCard } from '@/components/profile/ReferralCard';
import { Modal } from '@/components/ui/Modal';
import { YourCoachCard } from '@/components/coach/YourCoachCard';
import { announceOnce } from '@/lib/purchaseNotice';
import { TierBadge } from '@/components/challenges/TierBadge';
import { isTier } from '@/lib/challengeDaily';
import { HealthScreeningFields, LifestyleHabitsFields } from '@/components/ui/HealthScreening';
import type { MembershipConfig, MembershipPlan, CoachingPlan, CoachingApplication, PlanBillingPeriodMonths, MedicalHistoryAnswers } from '@/types';

// Separate component so useSearchParams doesn't block the page render
function SubscribeSuccessHandler({ onSuccess }: { onSuccess: () => void }) {
  const searchParams = useSearchParams();
  useEffect(() => {
    const subscribed = searchParams.get('subscribed');
    // Same one-shot guard as the dashboard's SubscribeSuccess — a reload
    // of this URL must not re-thank or re-report the sale.
    if (subscribed === '1') {
      if (announceOnce('1')) {
        toast.success('Membership activated! Welcome aboard 🎉');
        trackEvent('Purchase');
      }
      onSuccess();
    } else if (subscribed === 'coaching') {
      if (announceOnce('coaching')) {
        toast.success('Coaching plan activated! Your coach has been told and will be in touch 🎉');
        trackEvent('Purchase');
      }
      onSuccess();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

export default function ProfilePage() {
  const { user, profile, refreshProfile } = useAuth();
  // Profile photo: resized client-side to 512px, uploaded under the
  // member's own avatars/ path, then the URL is written to the user doc
  // that AuthContext streams — so the header and every Avatar update on
  // their own. The profile page still had no way to set a picture at
  // all; the only avatars in the app were the ones Google sign-in
  // happened to provide.
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  // Hidden once the app is running from the home screen — the guide is for
  // people still opening it in a browser tab.
  const [isStandalone, setIsStandalone] = useState(true);
  useEffect(() => {
    // Already "installed": the home-screen PWA, or the Android/iOS app
    // (its web view is not display-mode standalone, so check the app marker).
    setIsStandalone(window.matchMedia('(display-mode: standalone)').matches
      || (navigator as Navigator & { standalone?: boolean }).standalone === true
      || nativeBillingBlocked());
  }, []);
  async function handlePhotoPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    if (!file.type.startsWith('image/')) { toast.error('Pick a photo'); return; }
    if (file.size > 20 * 1024 * 1024) { toast.error('Photo must be under 20 MB'); return; }
    setUploadingPhoto(true);
    try {
      const small = await compressImage(file, { maxDimension: 512, quality: 0.85 });
      const cfg = await getSystemConfig().catch(() => null);
      const provider = resolveStorageProvider(cfg?.storageProvider);
      const url = await uploadUserContent(provider, user, small, 'avatars');
      await updateUserDoc(user.uid, { photoURL: url });
      toast.success('Profile photo updated');
    } catch {
      toast.error('Could not update your photo. Try again.');
    } finally {
      setUploadingPhoto(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  }

  const { theme } = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const [editModal, setEditModal] = useState(false);
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [saving, setSaving] = useState(false);
  const [hasConversation, setHasConversation] = useState(false);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [membershipConfig, setMembershipConfig] = useState<MembershipConfig | null>(null);
  const [membershipPlans, setMembershipPlans] = useState<MembershipPlan[]>([]);
  const [subscribingMembershipPlanId, setSubscribingMembershipPlanId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [resuming, setResuming] = useState(false);
  const [coachingPlans, setCoachingPlans] = useState<CoachingPlan[]>([]);
  const [subscribingPlanId, setSubscribingPlanId] = useState<string | null>(null);
  const [coachingApplication, setCoachingApplication] = useState<CoachingApplication | null>(null);
  const [applyPlan, setApplyPlan] = useState<CoachingPlan | null>(null);
  const [applyForm, setApplyForm] = useState({ currentWeight: '', goals: '', experience: '', injuries: '', availability: '' });
  // Health screening / lifestyle habits moved here from signup onboarding,
  // where they were fifteen mandatory questions gating first use. Here a
  // human trainer actually reads them, and the person filling this in has
  // already decided they want 1:1 coaching.
  const [applyMedical, setApplyMedical] = useState<MedicalHistoryAnswers>({});
  const updateApplyMedical = (patch: Partial<MedicalHistoryAnswers>) =>
    setApplyMedical((m) => ({ ...m, ...patch }));
  const [applySubmitting, setApplySubmitting] = useState(false);

  const refreshCoachingApplication = () => {
    if (!user) return;
    getUserCoachingApplication(user.uid).then(setCoachingApplication).catch(() => {});
  };

  // Live, and gates the tile's visibility (see below) — a member has no
  // conversation until staff messages them first, so this used to link to
  // an inbox that opened to nothing, with no explanation why. Matches the
  // same gating already used for the Messages icon in Header.
  useEffect(() => {
    if (!user) return;
    const unsub = subscribeUserConversations(user.uid, (convs) => {
      setHasConversation(convs.length > 0);
      setUnreadMessages(convs.filter(c => c.unreadByUser).length);
    });
    return unsub;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  useEffect(() => {
    if (!user) return;
    getMembershipConfig().then(setMembershipConfig).catch(() => {});
    // Native apps show no plans or prices (store billing rules).
    if (!nativeBillingBlocked()) {
      getCoachingPlans().then(plans => setCoachingPlans(plans.filter(p => p.active))).catch((err) => console.error('[Profile] Failed to load coaching plans:', err));
      getMembershipPlans().then(plans => setMembershipPlans(plans.filter(p => p.active))).catch((err) => console.error('[Profile] Failed to load membership plans:', err));
    }
    refreshCoachingApplication();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleSubscribeCoachingPlan = async (planId: string) => {
    if (!user) return;
    setSubscribingPlanId(planId);
    const err = await startCoachingCheckout(user, planId);
    if (err) { toast.error(err); setSubscribingPlanId(null); }
  };

  const openApplyModal = (plan: CoachingPlan) => {
    setApplyForm({ currentWeight: '', goals: '', experience: '', injuries: '', availability: '' });
    // Prefill from whatever the profile already has (e.g. an older account
    // that answered these during onboarding before they moved here), so a
    // returning user isn't re-answering questions the app already knows.
    setApplyMedical(profile?.medicalHistory ?? {});
    setApplyPlan(plan);
  };

  const handleSubmitApplication = async () => {
    if (!user || !applyPlan) return;
    if (!applyForm.currentWeight.trim() || !applyForm.goals.trim()) {
      toast.error('Please fill in at least your current weight and goals.');
      return;
    }
    setApplySubmitting(true);
    try {
      // Only send answers actually given — undefined values would be
      // rejected by Firestore, and an empty object is cleaner than a doc
      // full of nulls for the trainer reading it in the admin panel.
      const answeredMedical = Object.fromEntries(
        Object.entries(applyMedical).filter(([, v]) => v !== undefined && v !== '')
      );
      await submitCoachingApplication({
        userId: user.uid,
        userName: profile?.displayName || user.email || 'Unknown',
        userEmail: user.email || '',
        planId: applyPlan.id,
        planName: applyPlan.name,
        ...applyForm,
        ...(Object.keys(answeredMedical).length > 0 ? { medicalHistory: answeredMedical } : {}),
      });
      toast.success('Application submitted! Your trainer will review it shortly.');
      setApplyPlan(null);
      refreshCoachingApplication();
    } catch {
      toast.error('Failed to submit application. Please try again.');
    } finally {
      setApplySubmitting(false);
    }
  };

  const handleSave = async () => {
    if (!user || !displayName.trim()) return;
    setSaving(true);
    try {
      await updateUserDoc(user.uid, { displayName: displayName.trim() });
      await refreshProfile();
      setEditModal(false);
      toast.success('Profile updated!');
    } catch {
      toast.error('Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const [selectedPlanPeriod, setSelectedPlanPeriod] = useState<Record<string, PlanBillingPeriodMonths>>({});
  const handleSubscribeMembershipPlan = async (planId: string) => {
    if (!user) return;
    const plan = membershipPlans.find((p) => p.id === planId);
    const defaultMonths = plan ? getPlanBillingPeriods(plan)[0]?.months : undefined;
    setSubscribingMembershipPlanId(planId);
    const err = await startPlanCheckout(user, planId, selectedPlanPeriod[planId] ?? defaultMonths ?? 1);
    if (err) { toast.error(err); setSubscribingMembershipPlanId(null); }
  };

  const [openingPortal, setOpeningPortal] = useState(false);
  const handleManageBilling = async () => {
    if (!user) return;
    setOpeningPortal(true);
    const err = await openBillingPortal(user);
    if (err) { toast.error(err); setOpeningPortal(false); }
  };

  const [changingPlanId, setChangingPlanId] = useState<string | null>(null);
  // Switches the existing subscription's price directly instead of sending
  // an already-active member to Stripe's billing portal — the portal can't
  // offer "Update subscription" here since these plans only ever exist as
  // inline price_data at checkout time, never as permanent Stripe Price
  // objects the portal could list a catalog from. See
  // /api/stripe/change-plan's own comment for the full reasoning.
  const handleSwitchPlan = async (planId: string, planName: string, periodMonths: PlanBillingPeriodMonths) => {
    if (!user) return;
    setChangingPlanId(planId);
    // Previews the proration amount and confirms with the user before
    // committing — same shared flow PlanUpgradeScreen uses.
    const { changed, error } = await confirmAndChangePlan(user, planId, planName, periodMonths);
    if (error) toast.error(error);
    else if (changed) {
      toast.success('Plan updated');
      await refreshProfile().catch(() => {});
    }
    setChangingPlanId(null);
  };

  // membership and coaching are two independent Stripe subscriptions a
  // user can hold at once — cancelling one must never touch the other, so
  // which one is explicit rather than assumed.
  // A store-billed membership bought in the iPhone app (vs Google Play).
  const appleMember = (profile?.membership as { store?: string } | undefined)?.store === 'app_store';
  const handleCancelSubscription = async (kind: 'membership' | 'coaching') => {
    if (!user) return;
    // A Google Play subscription can only be cancelled by Google Play; the
    // Stripe endpoint knows nothing about it and would just error.
    if (kind === 'membership' && (profile?.membership as { source?: string } | undefined)?.source === 'google_play') {
      window.open(appleMember ? 'https://apps.apple.com/account/subscriptions' : 'https://play.google.com/store/account/subscriptions?sku=wf_monthly&package=com.warfarefitness.app', '_blank');
      return;
    }
    const label = kind === 'coaching' ? '1:1 coaching' : 'membership';
    if (!confirm(`Cancel your ${label}? You will keep access until the end of your current billing period.`)) return;
    setCancelling(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/stripe/cancel-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ kind }),
      });
      const data = await res.json() as { ok?: boolean; error?: string };
      if (data.ok) {
        toast.success(`${kind === 'coaching' ? 'Coaching' : 'Membership'} cancelled — access continues until your billing period ends`);
        await refreshProfile();
      } else {
        toast.error(data.error ?? `Failed to cancel ${label}`);
      }
    } catch {
      toast.error(`Failed to cancel ${label}`);
    } finally {
      setCancelling(false);
    }
  };

  // The mirror of cancel: a period-end cancellation is just a flag on the
  // live Stripe subscription, so it can be undone until the period runs
  // out. Without this, the card went from "Cancel Membership" to a dead
  // notice with no way back.
  const handleResumeSubscription = async (kind: 'membership' | 'coaching') => {
    if (!user) return;
    const label = kind === 'coaching' ? '1:1 coaching' : 'membership';
    setResuming(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/stripe/resume-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ kind }),
      });
      const data = await res.json() as { ok?: boolean; error?: string };
      if (data.ok) {
        toast.success(`${kind === 'coaching' ? 'Coaching' : 'Membership'} resumed — it renews as before`);
        await refreshProfile();
      } else {
        toast.error(data.error ?? `Failed to resume ${label}`);
      }
    } catch {
      toast.error(`Failed to resume ${label}`);
    } finally {
      setResuming(false);
    }
  };

  const totalWorkouts = profile?.statsCache?.totalWorkouts ?? profile?.stats?.totalWorkouts ?? 0;
  const streak = profile?.statsCache?.streak ?? profile?.stats?.streak ?? 0;
  const powerLevel = profile?.powerLevel ?? profile?.stats?.powerLevel ?? 0;

  // 100 XP per level (xpToNextLevel): how far into the current level the member is.
  const levelXp = xpToNextLevel(Number((profile as { xp?: number } | null)?.xp) || 0);
  const levelPct = Math.round((levelXp.current / levelXp.needed) * 100);
  const xpNeeded = levelXp.needed - levelXp.current;

  const membershipStatus = profile?.membership?.status ?? 'none';
  const isActive = membershipStatus === 'active';

  const expiresAt = profile?.membership?.expiresAt
    ? (() => {
        const raw = profile.membership!.expiresAt as { toDate?: () => Date } | string | number;
        if (typeof raw === 'object' && raw !== null && 'toDate' in raw) return (raw as { toDate: () => Date }).toDate();
        return new Date(raw as string | number);
      })()
    : null;

  const weightUnit = (profile?.weightUnit as 'kg' | 'lbs') ?? 'kg';
  // stats.totalWeightLifted is stored in kg (the session logger converts a
  // lbs entry before saving). Shown in the member's unit: switching kg→lbs
  // used to relabel the same number.
  const totalLiftedKg = profile?.stats?.totalWeightLifted ?? 0;
  const totalLiftedShown = Math.round(weightUnit === 'lbs' ? kgToLbs(totalLiftedKg) : totalLiftedKg).toLocaleString('en-US');
  const trialDays = (membershipConfig as (MembershipConfig & { trialDays?: number }) | null)?.trialDays ?? 0;
  const paidTrialEnabled = !!membershipConfig?.paidTrialEnabled;
  const discountPercent = getActiveDiscountPercent(membershipConfig);
  const inTrial = isInFreeTrial(membershipConfig, profile?.createdAt, profile?.signupPlatform);
  const trialEndsAt = freeTrialEndsAt(membershipConfig, profile?.createdAt, profile?.signupPlatform);

  const stats = [
    { icon: Dumbbell, label: 'Workouts', value: totalWorkouts, sub: '' },
    { icon: Flame, label: 'Streak', value: `${streak}d`, sub: '' },
    // The tier name is the member's real rank for this level, not a made-up percentile.
    { icon: Zap, label: 'Level', value: powerLevel, sub: getLevelTitle(powerLevel) },
    // Was `currentWeightKg ?? totalWeightLifted` — i.e. it showed the user's
    // BODY weight under a "total lifted" label for anyone who'd ever logged a
    // weigh-in, contradicting the badge above that reads totalWeightLifted.
    { icon: Trophy, label: `Total ${weightUnit}`, value: totalLiftedShown, sub: 'Lifted' },
  ];

  // Show membership to all non-admin/trainer users, and also to admin so they can see what users see
  // Billed by Google Play: the website's Stripe plan cards, plan switch and
  // billing portal cannot act on it, so those are replaced by a status card.
  const playMember = (profile?.membership as { source?: string; status?: string } | undefined)?.source === 'google_play' && profile?.membership?.status === 'active';
  const showMembershipSection = !!membershipConfig?.enabled && membershipPlans.length > 0 && !playMember;

  return (
    <div>
      <Suspense fallback={null}>
        <SubscribeSuccessHandler onSuccess={refreshProfile} />
      </Suspense>
      <Header title="Profile" />
      {/* Gold gradient for the stat icons; follows the member's theme colour. */}
      <svg width="0" height="0" className="absolute" aria-hidden>
        <defs>
          <linearGradient id="pf2Gold" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--accent-light)' }} />
            <stop offset="1" style={{ stopColor: 'rgb(var(--accent-deep-rgb))' }} />
          </linearGradient>
        </defs>
      </svg>
      <div className="pf2 px-4 py-4 space-y-4">
        {/* Profile Card */}
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
          <div className="pf2-hero">
            <div className="pf2-avatar relative inline-block mb-4 p-[3px] rounded-full">
              {/* Tap the picture to change it. The pencil on the other side
                  still edits the name — two controls, two jobs, no menu. */}
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                disabled={uploadingPhoto}
                aria-label="Change profile photo"
                className="block rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60"
              >
                <Avatar name={profile?.displayName} src={profile?.photoURL} size="xl" className="ring-4 ring-background" />
              </button>
              <span className="absolute bottom-0 left-0 w-7 h-7 bg-surface-elevated border border-white/10 rounded-full flex items-center justify-center pointer-events-none">
                <Camera className="w-3.5 h-3.5 text-white" />
              </span>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handlePhotoPick}
              />
              <button
                onClick={() => { setDisplayName(profile?.displayName ?? ''); setEditModal(true); }}
                aria-label="Edit name"
                className="absolute bottom-0 right-0 w-7 h-7 bg-accent rounded-full flex items-center justify-center"
              >
                <Edit2 className="w-3.5 h-3.5 text-black" />
              </button>
            </div>
            <div className="flex items-center justify-center gap-1.5">
              <h2 className="text-[22px] font-black text-white tracking-tight inline-flex items-center gap-2 flex-wrap justify-center">{profile?.displayName || 'Athlete'}{isHeroMember(profile as never) && <HeroBadge size="md" />}</h2>
              <QuestBadgeRow questIds={profile?.questsCompleted ?? []} />
            </div>
            <p className="text-text-secondary text-sm mt-0.5">{user?.email}</p>
            <div className="pf2-pills">
              <span className={`pf2-pill ${profile?.role === 'admin' ? 'is-red' : profile?.role === 'trainer' ? 'is-gold' : ''}`}>
                {profile?.role === 'admin' && <i aria-hidden />}{profile?.role || 'user'}
              </span>
              <span className="pf2-pill">Lvl {powerLevel}</span>
              <span className="pf2-pill is-gold">{totalLiftedShown} {weightUnit} lifted</span>
              {(isActive || inTrial) && (
                <span className="pf2-pill is-gold"><Crown className="w-3 h-3" aria-hidden />{inTrial && !isActive ? 'Trial' : 'Member'}</span>
              )}
            </div>
          </div>
        </motion.div>

        <YourCoachCard />

        {/* Plans — platform membership + 1:1 coaching, unified pricing-card layout */}
        {(showMembershipSection || coachingPlans.length > 0) && (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
            <div className="text-center mb-4">
              <h2 className="text-lg font-black text-white">Choose Your Plan</h2>
              <p className="text-xs text-text-secondary mt-0.5">Unlock full access or go all-in with 1:1 coaching</p>
            </div>

            <div className="space-y-4">
              {inTrial && (
                <div className="p-3 bg-accent/5 border border-accent/20 rounded-xl text-center">
                  <p className="text-xs text-accent font-medium">
                    {trialEndsAt ? `Free trial — ends ${trialEndsAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : 'Free trial active'}. Pick a plan below to continue after.
                  </p>
                </div>
              )}

              {showMembershipSection && membershipPlans.map((plan) => {
                const isCurrentPlan = isActive && profile?.membership?.planId === plan.id;
                const periods = getPlanBillingPeriods(plan);
                // A plan with no valid price on any term can't be purchased —
                // only worth showing at all if it's the member's existing
                // plan (so "YOUR PLAN" doesn't just disappear if an admin
                // later clears its pricing).
                if (periods.length === 0 && !isCurrentPlan) return null;
                const period = selectedPlanPeriod[plan.id] ?? periods[0]?.months ?? 1;
                const activePeriod = periods.find((p) => p.months === period) ?? periods[0] ?? { months: 1 as const, price: 0, label: 'Monthly' };
                return (
                  <div key={plan.id} className={`relative rounded-2xl border-2 p-5 ${isCurrentPlan ? 'border-accent bg-accent/[0.03]' : 'border-white/10 bg-surface'}`}>
                    {isCurrentPlan && (
                      <div className="absolute -top-3 left-4 px-2.5 py-0.5 bg-accent rounded-full">
                        <span className="text-[10px] font-bold text-black">YOUR PLAN</span>
                      </div>
                    )}
                    {discountPercent > 0 && !isCurrentPlan && (
                      <div className="absolute -top-3 right-4 px-2.5 py-0.5 bg-danger rounded-full">
                        <span className="text-[10px] font-bold text-white">{discountPercent}% OFF</span>
                      </div>
                    )}
                    <div className="flex items-center gap-2 mb-1">
                      <Crown className="w-4 h-4 text-accent" />
                      <p className="text-xs font-bold text-accent uppercase tracking-wide">{plan.name}</p>
                    </div>
                    <div className="flex items-baseline gap-2 mt-2">
                      {discountPercent > 0 && !isCurrentPlan ? (
                        <>
                          <span className="text-3xl font-black text-white">${applyDiscount(activePeriod.price, discountPercent).toFixed(2)}</span>
                          <span className="text-sm text-text-tertiary line-through">${activePeriod.price.toFixed(2)}</span>
                        </>
                      ) : (
                        <span className="text-3xl font-black text-white">${activePeriod.price.toFixed(2)}</span>
                      )}
                      <span className="text-sm text-text-secondary">{activePeriod.months === 1 ? '/month' : ` / ${activePeriod.months}mo`}</span>
                    </div>
                    {/* Discount coupon is duration:'once' (see
                        plan-checkout/route.ts) — first payment only, not
                        the ongoing rate. */}
                    {discountPercent > 0 && !isCurrentPlan && (
                      <p className="text-[11px] text-text-tertiary mt-1">
                        First payment only — renews at ${activePeriod.price.toFixed(2)}{activePeriod.months === 1 ? '/month' : ` / ${activePeriod.months}mo`}
                      </p>
                    )}
                    {periods.length > 1 && !isCurrentPlan && (
                      <div className="flex gap-1.5 mt-3 flex-wrap">
                        {periods.map((p) => (
                          <button
                            key={p.months}
                            onClick={() => setSelectedPlanPeriod((s) => ({ ...s, [plan.id]: p.months }))}
                            className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border transition-colors ${p.months === period ? 'bg-accent text-black border-accent' : 'bg-surface-elevated text-text-secondary border-border'}`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    )}
                    {trialDays > 0 && !isCurrentPlan && (paidTrialEnabled || !inTrial) && (
                      <p className="text-xs text-accent mt-1">
                        {paidTrialEnabled ? `$${((membershipConfig?.trialPriceCents ?? 100) / 100).toFixed(2)} for ${trialDays} days, then this price applies` : `${trialDays}-day free trial included`}
                      </p>
                    )}
                    {plan.description && (
                      <p className="text-xs text-text-secondary mt-2 leading-relaxed">{plan.description}</p>
                    )}

                    {plan.features.length > 0 && (
                      <ul className="mt-4 space-y-2">
                        {plan.features.map((f) => (
                          <li key={f} className="flex items-center gap-2 text-xs text-text-secondary">
                            <CheckCircle className="w-3.5 h-3.5 text-accent flex-shrink-0" /> {f}
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="mt-5">
                      {isCurrentPlan ? (
                        profile?.membership?.cancelAtPeriodEnd ? (
                          <>
                            <p className="text-xs text-text-tertiary text-center py-2">
                              Cancelled — access continues until {expiresAt ? expiresAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'the end of your billing period'}.
                            </p>
                            <Button fullWidth onClick={() => handleResumeSubscription('membership')} loading={resuming}>
                              <Crown className="w-4 h-4" /> {resuming ? 'Resuming…' : 'Resume Membership'}
                            </Button>
                            <p className="text-[10px] text-text-tertiary text-center mt-2">Same plan, same price, same renewal date. No new checkout.</p>
                          </>
                        ) : (
                          <>
                            <div className="text-center py-2 mb-2 bg-success/10 border border-success/20 rounded-xl">
                              <p className="text-xs text-success font-medium">
                                {expiresAt ? `Renews ${expiresAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}` : 'Active'}
                              </p>
                            </div>
                            <Button size="sm" variant="ghost" fullWidth onClick={() => handleCancelSubscription('membership')} loading={cancelling}>
                              Cancel Membership
                            </Button>
                          </>
                        )
                      ) : (
                        isActive ? (
                          // Was wired to Stripe's billing portal — which
                          // can't offer a plan switcher for these plans at
                          // all (see handleSwitchPlan's comment above), so
                          // this button dead-ended with no options to pick
                          // from. Now switches the subscription's price
                          // directly, same server route the paywall's
                          // PlanUpgradeScreen uses.
                          <>
                            <Button fullWidth variant="secondary" onClick={() => handleSwitchPlan(plan.id, plan.name, activePeriod.months)} loading={changingPlanId === plan.id}>
                              <Crown className="w-4 h-4" /> {changingPlanId === plan.id ? 'Updating Plan…' : 'Switch to This Plan'}
                            </Button>
                            <p className="text-[10px] text-text-tertiary text-center mt-2">Prorated automatically by Stripe.</p>
                          </>
                        ) : (
                          <>
                            <Button
                              fullWidth
                              onClick={() => handleSubscribeMembershipPlan(plan.id)}
                              loading={subscribingMembershipPlanId === plan.id}
                            >
                              <Crown className="w-4 h-4" /> {subscribingMembershipPlanId === plan.id ? 'Opening Checkout…' : (trialDays > 0 && !inTrial ? (paidTrialEnabled ? `Start for $${((membershipConfig?.trialPriceCents ?? 100) / 100).toFixed(2)}` : 'Start Free Trial') : 'Subscribe Now')}
                            </Button>
                            <p className="text-[10px] text-text-tertiary text-center mt-2">Secure payment via Stripe. Cancel anytime.</p>
                          </>
                        )
                      )}
                    </div>
                  </div>
                );
              })}

              {coachingPlans.map((plan) => {
                const isCurrentPlan = profile?.coaching?.status === 'active' && profile?.coaching?.planId === plan.id;
                return (
                  <div key={plan.id} className={`relative rounded-2xl border-2 p-5 ${isCurrentPlan ? 'border-accent bg-accent/[0.03]' : 'border-white/10 bg-surface'}`}>
                    {isCurrentPlan && (
                      <div className="absolute -top-3 left-4 px-2.5 py-0.5 bg-accent rounded-full">
                        <span className="text-[10px] font-bold text-black">YOUR PLAN</span>
                      </div>
                    )}
                    {discountPercent > 0 && !isCurrentPlan && (
                      <div className="absolute -top-3 right-4 px-2.5 py-0.5 bg-danger rounded-full">
                        <span className="text-[10px] font-bold text-white">{discountPercent}% OFF</span>
                      </div>
                    )}
                    <div className="flex items-center gap-2 mb-1">
                      <Trophy className="w-4 h-4 text-accent" />
                      <p className="text-xs font-bold text-accent uppercase tracking-wide">{plan.name}</p>
                    </div>
                    <div className="flex items-baseline gap-2 mt-2">
                      {discountPercent > 0 && !isCurrentPlan ? (
                        <>
                          <span className="text-3xl font-black text-white">${applyDiscount(plan.priceMonthly, discountPercent).toFixed(2)}</span>
                          <span className="text-sm text-text-tertiary line-through">${plan.priceMonthly.toFixed(2)}</span>
                        </>
                      ) : (
                        <span className="text-3xl font-black text-white">${plan.priceMonthly.toFixed(2)}</span>
                      )}
                      <span className="text-sm text-text-secondary">/month</span>
                    </div>
                    {/* First-payment-only discount — same as above. */}
                    {discountPercent > 0 && !isCurrentPlan && (
                      <p className="text-[11px] text-text-tertiary mt-1">
                        First payment only — renews at ${plan.priceMonthly.toFixed(2)}/month
                      </p>
                    )}
                    {plan.description && <p className="text-xs text-text-secondary mt-2">{plan.description}</p>}

                    {plan.features?.length > 0 && (
                      <ul className="mt-4 space-y-2">
                        {plan.features.map((f, i) => (
                          <li key={i} className="flex items-center gap-2 text-xs text-text-secondary">
                            <CheckCircle className="w-3.5 h-3.5 text-accent flex-shrink-0" /> {f}
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="mt-5">
                      {isCurrentPlan ? (
                        profile?.coaching?.cancelAtPeriodEnd ? (
                          <>
                            <p className="text-xs text-text-tertiary text-center py-2">
                              Cancelled — access continues until the end of your billing period.
                            </p>
                            <Button fullWidth onClick={() => handleResumeSubscription('coaching')} loading={resuming}>
                              <Crown className="w-4 h-4" /> {resuming ? 'Resuming…' : 'Resume Coaching'}
                            </Button>
                          </>
                        ) : (
                          <>
                            <div className="text-center py-2 mb-2 bg-success/10 border border-success/20 rounded-xl">
                              <p className="text-xs text-success font-medium">Active</p>
                            </div>
                            <Button size="sm" variant="ghost" fullWidth onClick={() => handleCancelSubscription('coaching')} loading={cancelling}>
                              Cancel Coaching
                            </Button>
                          </>
                        )
                      ) : coachingApplication?.planId === plan.id && coachingApplication.status === 'pending' ? (
                        <div className="text-center py-2.5 bg-yellow-400/10 border border-yellow-400/20 rounded-xl">
                          <p className="text-xs text-yellow-400 font-medium">Application under review — we&apos;ll notify you soon</p>
                        </div>
                      ) : coachingApplication?.planId === plan.id && coachingApplication.status === 'approved' ? (
                        <Button
                          fullWidth
                          onClick={() => handleSubscribeCoachingPlan(plan.id)}
                          loading={subscribingPlanId === plan.id}
                        >
                          <Crown className="w-4 h-4" /> {subscribingPlanId === plan.id ? 'Opening Checkout…' : 'Pay for 1:1 Coaching'}
                        </Button>
                      ) : coachingApplication?.planId === plan.id && coachingApplication.status === 'rejected' ? (
                        <div className="space-y-2">
                          <div className="text-center py-2 bg-danger/10 border border-danger/20 rounded-xl">
                            <p className="text-xs text-danger font-medium">
                              {coachingApplication.rejectionReason || 'Application not approved at this time'}
                            </p>
                          </div>
                          <Button fullWidth variant="secondary" onClick={() => openApplyModal(plan)}>
                            Apply Again
                          </Button>
                        </div>
                      ) : (
                        <Button fullWidth onClick={() => openApplyModal(plan)}>
                          <Crown className="w-4 h-4" /> Apply for 1:1 Coaching
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}

        {/* Stats */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="grid grid-cols-2 gap-3"
        >
          {stats.map(({ icon: Icon, label, value, sub }) => (
            <Card key={label} className="pf-card pf2-stat">
              <Icon className="pf2-gold" strokeWidth={1.6} aria-hidden />
              <div className="min-w-0">
                <p className="pf2-num text-white">{value}</p>
                <p className="pf2-lab">{label}</p>
                {sub && <p className="pf2-sub">{sub}</p>}
              </div>
            </Card>
          ))}
        </motion.div>

        {/* Fitness Level Bar */}
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
          <Card className="pf-card pf2-level">
            <div className="pf2-ring" style={{ ['--p' as string]: `${levelPct}%` }}>
              <b className="text-white">{powerLevel}</b><span>LVL</span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[17px] font-bold text-white leading-tight">Fitness Level {powerLevel}</p>
              <p className="text-xs text-text-secondary mt-1">Complete workouts to increase your power level</p>
              <p className="pf2-sub mt-2">Next level: {xpNeeded} XP required</p>
              <div className="pf2-bar"><motion.i initial={{ width: 0 }} animate={{ width: `${levelPct}%` }} transition={{ duration: 0.8, delay: 0.3 }} /></div>
            </div>
          </Card>
        </motion.div>

        {/* Referral — self-hides while nobody has joined yet, so a new
            account never sees "0 people joined". Above Progress Hub: a
            real social-proof number is the more interesting card of the
            two and earns the higher slot. */}
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.155 }}>
          <ReferralCard />
          {profile?.role !== 'trainer' && profile?.role !== 'admin' && (
            <Link href="/coach-with-us" className="block text-center text-xs text-text-tertiary hover:text-white transition-colors py-1" data-testid="coach-with-us-link">
              Are you a coach? Apply to coach with us
            </Link>
          )}
        </motion.div>

        {/* Your equipment: what the session screen checks each exercise
            against. Members from before the picker have nothing set, and
            the card says so instead of guessing. */}
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.158 }}>
          <EquipmentCard />
        </motion.div>

        {/* Progress Hub */}
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.16 }}>
          <Link href="/progress">
            <Card className="pf-card p-4 flex items-center gap-3 hover:bg-white/5 transition-colors">
              <PfArt name="progress" />
              <div className="pf-ic">
                <TrendingUp className="w-6 h-6 text-accent" />
              </div>
              <div className="flex-1">
                <p className="text-base font-bold text-white">Progress Hub</p>
                <p className="text-xs text-text-secondary">Level, weight trend, weekly activity</p>
              </div>
              <ChevronRight className="w-4 h-4 text-text-tertiary" />
            </Card>
          </Link>
        </motion.div>

        {/* Challenge badges — one per verified finish, newest first. Only
            present once there is at least one, so a new member's profile
            is not a row of empty slots. */}
        {(profile?.challengeBadges?.length ?? 0) > 0 && (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.16 }}>
            <Card className="p-4">
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-medium text-white">Challenges finished</p>
                <Link href="/community/challenges" className="text-xs text-accent font-semibold">See all</Link>
              </div>
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1" style={{ scrollbarWidth: 'none' }}>
                {[...(profile?.challengeBadges ?? [])].reverse().map((b) => (
                  <Link key={b.challengeId} href={`/community/challenges/${b.challengeId}`} className="flex-shrink-0 w-32 rounded-xl border border-accent/30 px-3 py-2.5" style={{ background: 'linear-gradient(135deg, rgba(var(--accent-rgb) / 0.18), rgba(var(--accent-rgb) / 0.03))' }}>
                    <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-accent flex items-center gap-1.5">Verified{isTier(b.tier) && <TierBadge tier={b.tier} />}</p>
                    <p className="text-xs font-bold text-white mt-0.5 line-clamp-2 leading-snug">{b.title}</p>
                    {b.result && <p className="text-[11px] text-text-secondary tabular-nums mt-1">{b.result}</p>}
                  </Link>
                ))}
              </div>
            </Card>
          </motion.div>
        )}

        {(profile?.role === 'trainer' || profile?.role === 'admin') && (
          <Link href="/coach" className="block">
            <Card className="pf-card p-4 flex items-center gap-3 hover:bg-white/5 transition-colors">
              <div className="pf-ic">
                <Users className="w-6 h-6 text-accent" />
              </div>
              <div className="flex-1">
                <p className="text-base font-bold text-white">Coach dashboard</p>
                <p className="text-xs text-text-secondary">Your clients, their workouts and who needs attention</p>
              </div>
              <ChevronRight className="w-4 h-4 text-text-tertiary" aria-hidden />
            </Card>
          </Link>
        )}

        {/* Strength ranks */}
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.16 }}>
          <Link href="/strength">
            <Card className="pf-card p-4 flex items-center gap-3 hover:bg-white/5 transition-colors">
              <div className="pf-ic">
                <Medal className="w-6 h-6 text-accent" />
              </div>
              <div className="flex-1">
                <p className="text-base font-bold text-white">My strength</p>
                <p className="text-xs text-text-secondary">Ranks for every lift, leaderboards</p>
              </div>
              <ChevronRight className="w-5 h-5 text-text-tertiary" />
            </Card>
          </Link>
        </motion.div>

        {/* Achievements */}
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.17 }}>
          <Link href="/achievements">
            <Card className="pf-card p-4 flex items-center gap-3 hover:bg-white/5 transition-colors">
              <PfArt name="achievements" />
              <div className="pf-ic">
                <Trophy className="w-6 h-6 text-accent" />
              </div>
              <div className="flex-1">
                <p className="text-base font-bold text-white">Achievements</p>
                <p className="text-xs text-text-secondary">{(profile?.achievements?.length ?? 0)} unlocked</p>
              </div>
              <ChevronRight className="w-4 h-4 text-text-tertiary" />
            </Card>
          </Link>
        </motion.div>

        {/* Quests */}
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.175 }}>
          <Link href="/quests">
            <Card className="pf-card p-4 flex items-center gap-3 hover:bg-white/5 transition-colors">
              <PfArt name="quests" />
              <div className="pf-ic">
                <Swords className="w-6 h-6 text-accent" />
              </div>
              <div className="flex-1">
                <p className="text-base font-bold text-white">Quests</p>
                <p className="text-xs text-text-secondary">{(profile?.questsCompleted?.length ?? 0)} missions completed</p>
              </div>
              <ChevronRight className="w-4 h-4 text-text-tertiary" />
            </Card>
          </Link>
        </motion.div>

        {/* Messages from Admin — hidden entirely until staff has actually
            messaged this account at least once; previously always shown and
            linked into an inbox with nothing in it and no explanation why. */}
        {hasConversation && (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.18 }}>
            <Link href="/messages">
              <Card className="pf-card p-4 flex items-center gap-3 hover:bg-white/5 transition-colors">
                <PfArt name="support" />
                <div className="relative">
                  <div className="pf-ic">
                    <MessageSquare className="w-6 h-6 text-accent" />
                  </div>
                  {unreadMessages > 0 && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 bg-danger rounded-full flex items-center justify-center text-[10px] font-bold text-white">
                      {unreadMessages}
                    </span>
                  )}
                </div>
                <div className="flex-1">
                  <p className="text-base font-bold text-white">Messages</p>
                  <p className="text-xs text-text-secondary">{unreadMessages > 0 ? `${unreadMessages} unread` : 'View your conversations'}</p>
                </div>
              </Card>
            </Link>
          </motion.div>
        )}

        {/* Support — always shown, unlike Messages above. A member with no
            support history is exactly the person who needs to be able to find
            this, so gating it on having already used it would defeat it. */}
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.185 }}>
          <Link href="/support">
            <Card className="pf-card p-4 flex items-center gap-3 hover:bg-white/5 transition-colors">
              <PfArt name="support" />
              <div className="pf-ic">
                <LifeBuoy className="w-6 h-6 text-accent" />
              </div>
              <div className="flex-1">
                <p className="text-base font-bold text-white">Message Support</p>
                <p className="text-xs text-text-secondary">Question, billing issue, or a bug? Tell us.</p>
              </div>
              <ChevronRight className="w-4 h-4 text-text-tertiary" />
            </Card>
          </Link>
        </motion.div>

        {/* Guided tour of the home screen, retakeable any time. */}
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.186 }}>
          <button type="button" className="block w-full text-left" onClick={() => startAppTour(router, pathname)}>
            <Card className="pf-card p-4 flex items-center gap-3 hover:bg-white/5 transition-colors">
              <PfArt name="progress" />
              <div className="pf-ic">
                <Compass className="w-6 h-6 text-accent" />
              </div>
              <div className="flex-1">
                <p className="text-base font-bold text-white">Take the tour</p>
                <p className="text-xs text-text-secondary">A 30-second walkthrough of where everything is.</p>
              </div>
              <ChevronRight className="w-4 h-4 text-text-tertiary" />
            </Card>
          </button>
        </motion.div>

        {/* Install — the app is a PWA, and a member who never adds it to the
            home screen never gets full screen, the faster launch, or push
            reminders. /download has the per-platform steps. */}
        {!isStandalone && (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1875 }}>
            <Link href="/download">
              <Card className="pf-card p-4 flex items-center gap-3 hover:bg-white/5 transition-colors">
                <PfArt name="install" />
                <div className="pf-ic">
                  <Smartphone className="w-6 h-6 text-accent" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-base font-bold text-white">Install the app</p>
                  <p className="text-xs text-text-secondary">Add it to your home screen for the best experience — full screen, faster, and reminders that reach you.</p>
                </div>
                <ChevronRight className="w-4 h-4 text-text-tertiary flex-shrink-0" />
              </Card>
            </Link>
          </motion.div>
        )}

        {/* Appearance */}
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.19 }}>
          <h2 className="text-xs font-medium text-text-tertiary uppercase tracking-wider mb-2 px-1">Appearance</h2>
          <Card className="pf-card p-4">
            <div className="flex items-center gap-3 mb-3">
              <div className="pf-ic"><Palette className="w-6 h-6 text-accent" /></div>
              <div>
                <p className="text-base font-bold text-white">Theme</p>
                <p className="text-xs text-text-secondary">{themeById(theme).name}. Changes the whole app, on every device you sign in on.</p>
              </div>
            </div>
            <ThemeGrid cols={4} />
          </Card>
        </motion.div>

        {/* Blocked members (Report / Block in Community): undo a block. */}
        {!!profile?.blockedUserIds?.length && user && (
          <Card className="p-4 space-y-2">
            <p className="text-xs text-text-secondary">Blocked members</p>
            {profile.blockedUserIds.map((id) => (
              <div key={id} className="flex items-center justify-between gap-3">
                <p className="text-sm text-white truncate">{profile.blockedNames?.[id] ?? 'Member'}</p>
                <button
                  onClick={() => { unblockUser(user.uid, id).then(() => toast.success('Unblocked')).catch(() => toast.error('Could not unblock')); }}
                  className="text-xs font-semibold text-accent hover:underline flex-shrink-0"
                >
                  Unblock
                </button>
              </div>
            ))}
          </Card>
        )}

        {/* Member Since */}
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
          <Card className="pf-card p-4 flex items-center justify-between gap-3">
            <PfArt name="member" />
            <div className="flex items-center gap-3">
            <div className="pf-ic">
              <CalendarCheck className="w-6 h-6 text-accent" />
            </div>
            <div>
              <p className="text-xs text-text-secondary mb-0.5">Member since</p>
              <p className="text-base font-bold text-white">
                {profile?.createdAt
                  ? new Date(
                      (profile.createdAt as { toDate?: () => Date }).toDate?.()?.getTime() || Date.now()
                    ).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
                  : 'Today'}
              </p>
            </div>
            </div>
            {isActive && !nativeBillingBlocked() && !playMember && (
              <button
                onClick={handleManageBilling}
                disabled={openingPortal}
                className="flex items-center gap-1 text-xs text-accent hover:underline disabled:opacity-50"
              >
                {openingPortal ? 'Opening…' : 'Manage billing'} <ExternalLink className="w-3 h-3" />
              </button>
            )}
          </Card>
        </motion.div>

        {/* Native apps, no membership yet: the way to the store's plans. */}
        {nativeBillingBlocked() && !isActive && (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.22 }}>
            <Link href="/membership" className="block">
              <Card className="p-4 flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-accent/15 flex items-center justify-center flex-shrink-0"><Crown className="w-5 h-5 text-accent" /></div>
                <div className="flex-1 min-w-0">
                  <p className="text-base font-bold text-white">Membership</p>
                  <p className="text-xs text-text-secondary">{inTrial ? 'You are on the free trial. See the plans.' : 'See the plans and subscribe.'}</p>
                </div>
                <ChevronRight className="w-5 h-5 text-text-tertiary" />
              </Card>
            </Link>
          </motion.div>
        )}

        {/* Native apps: status and cancel only. The stores forbid selling
            outside their billing inside an app, but cancelling an existing
            subscription is not a sale, and an easy cancel keeps members out
            of the "can't cancel" complaints. No prices, plan changes or
            resume here; those stay on the website. */}
        {(nativeBillingBlocked() || playMember) && isActive && (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.22 }}>
            <Card className="p-4 space-y-3">
              <div>
                <p className="text-xs text-text-secondary mb-0.5">Membership</p>
                <p className="text-sm font-medium text-white">
                  {profile?.membership?.cancelAtPeriodEnd
                    ? `Cancelled. Access continues until ${expiresAt ? expiresAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'the end of your billing period'}.`
                    : expiresAt ? `Active · renews ${expiresAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}` : 'Active'}
                </p>
              </div>
              {!profile?.membership?.cancelAtPeriodEnd && (
                <Button size="sm" variant="ghost" fullWidth onClick={() => handleCancelSubscription('membership')} loading={cancelling}>
                  Cancel Membership
                </Button>
              )}
              <p className="text-[11px] text-text-tertiary text-center">{playMember ? (appleMember ? 'Billed through the App Store. Manage or cancel it in Settings → Apple Account → Subscriptions.' : 'Billed through Google Play. Manage or cancel it in Google Play → Subscriptions.') : 'Billing details and receipts are on warfarefitness.com.'}</p>
            </Card>
          </motion.div>
        )}
      </div>

      {/* Edit Modal */}
      <Modal open={editModal} onClose={() => setEditModal(false)} title="Edit Profile">
        <div className="space-y-4">
          <Input
            label="Display Name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Your name"
          />
          <div className="flex gap-3">
            <Button variant="ghost" fullWidth onClick={() => setEditModal(false)}>Cancel</Button>
            <Button fullWidth loading={saving} onClick={handleSave}>Save</Button>
          </div>
        </div>
      </Modal>

      {/* 1:1 Coaching Application Modal */}
      <Modal
        open={!!applyPlan}
        onClose={() => setApplyPlan(null)}
        title={`Apply for ${applyPlan?.name ?? '1:1 Coaching'}`}
        footer={
          <div className="flex gap-3">
            <Button variant="ghost" className="flex-1 min-w-0" onClick={() => setApplyPlan(null)}>Cancel</Button>
            <Button className="flex-1 min-w-0" loading={applySubmitting} onClick={handleSubmitApplication}>
              Submit
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="text-xs text-text-secondary">
            Tell your trainer a bit about yourself. They&apos;ll review your application and get back to you.
          </p>
          <Input
            label="Current Weight"
            value={applyForm.currentWeight}
            onChange={(e) => setApplyForm((f) => ({ ...f, currentWeight: e.target.value }))}
            placeholder="e.g. 82kg / 180lbs"
          />
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-text-secondary">Goals</label>
            <textarea
              value={applyForm.goals}
              onChange={(e) => setApplyForm((f) => ({ ...f, goals: e.target.value }))}
              placeholder="What do you want to achieve? e.g. lose fat, build muscle, compete..."
              rows={2}
              style={{ backgroundColor: 'var(--surface-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--foreground)' }}
              className="w-full border rounded-xl px-4 py-3 text-sm placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-accent/40 focus:border-accent/40 transition-all resize-none"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-text-secondary">Training Experience</label>
            <textarea
              value={applyForm.experience}
              onChange={(e) => setApplyForm((f) => ({ ...f, experience: e.target.value }))}
              placeholder="e.g. 2 years lifting, beginner, former athlete..."
              rows={2}
              style={{ backgroundColor: 'var(--surface-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--foreground)' }}
              className="w-full border rounded-xl px-4 py-3 text-sm placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-accent/40 focus:border-accent/40 transition-all resize-none"
            />
          </div>
          <Input
            label="Injuries / Limitations (optional)"
            value={applyForm.injuries}
            onChange={(e) => setApplyForm((f) => ({ ...f, injuries: e.target.value }))}
            placeholder="e.g. bad knee, none"
          />
          <Input
            label="Availability"
            value={applyForm.availability}
            onChange={(e) => setApplyForm((f) => ({ ...f, availability: e.target.value }))}
            placeholder="e.g. 4x/week, mornings only"
          />
          <div className="pt-1 border-t border-white/8" />
          <p className="text-xs text-text-secondary">
            The questions below help your trainer build a program around any
            medical considerations. All optional — answer what you&apos;re
            comfortable sharing.
          </p>
          <HealthScreeningFields data={applyMedical} onChange={updateApplyMedical} />
          <LifestyleHabitsFields data={applyMedical} onChange={updateApplyMedical} />
        </div>
      </Modal>
    </div>
  );
}


function EquipmentCard() {
  const { user, profile, refreshProfile } = useAuth();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const current: EquipmentItem[] = Array.isArray(profile?.equipmentItems) ? (profile.equipmentItems as unknown[]).filter(isEquipmentItem) : [];
  const [draft, setDraft] = useState<EquipmentItem[]>(current);
  const openEditor = () => { setDraft(current); setOpen(true); };
  const save = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const tier = equipmentTier(draft);
      await updateUserDoc(user.uid, { equipmentItems: draft, ...(tier ? { equipment: tier } : {}) });
      await refreshProfile();
      toast.success('Equipment saved');
      setOpen(false);
    } catch { toast.error('Could not save'); }
    finally { setSaving(false); }
  };
  return (
    <>
      <button onClick={openEditor} className="w-full text-left">
        <Card className="pf-card p-4 flex items-center gap-3 hover:bg-white/5 transition-colors">
          <PfArt name="equipment" />
          <div className="pf-ic">
            <Dumbbell className="w-6 h-6 text-accent" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-base font-bold text-white">Your equipment</p>
            <p className="text-xs text-text-secondary truncate">
              {current.length === 0 ? 'Not set. Tell the app what you have and it flags what a session needs.' : `Manage your home and gym gear · ${current.length} ${current.length === 1 ? 'item' : 'items'} active`}
            </p>
          </div>
          <ChevronRight className="w-4 h-4 text-text-tertiary" />
        </Card>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Your equipment">
        <p className="text-sm text-text-secondary mb-4">Choose all that apply. Programs show the kit each session needs.</p>
        <EquipmentGrid compact selected={draft} onToggle={(i) => setDraft((d) => toggleEquipment(d, i))} />
        <div className="flex gap-2 mt-5">
          <Button variant="secondary" fullWidth onClick={() => setOpen(false)}>Cancel</Button>
          <Button fullWidth onClick={save} loading={saving} disabled={draft.length === 0}>Save</Button>
        </div>
      </Modal>
    </>
  );
}

/** Dark artwork behind the right side of a profile card, fading in from the left. */
function PfArt({ name }: { name: string }) {
  return <span aria-hidden className="pf-art" style={{ backgroundImage: `url(/profile/${name}.webp)` }} />;
}
