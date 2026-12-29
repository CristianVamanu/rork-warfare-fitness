'use client';
export const dynamic = 'force-dynamic';

import { isCoachingProgram } from '@/lib/coachingPrograms';
import { useState, useRef, useEffect, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Flame, Dumbbell, RefreshCw, Zap, Shield,
  ChevronRight, ChevronLeft, Loader2, CheckCircle,
  User, X, Home, Ban, Timer, TrendingDown, TrendingUp, PartyPopper, Check, AlertTriangle,
} from 'lucide-react';
import { getIdToken, type User as FirebaseUser } from 'firebase/auth';
import { useAuth } from '@/contexts/AuthContext';
import { signUp } from '@/lib/auth';
import { startPlanCheckout, startCoachingCheckout } from '@/lib/checkout';
import { saveOnboardingData, enrollInProgram, updateUserGoals, updateUserDoc, resolveProgram, getMembershipConfig, getMembershipPlans } from '@/lib/firestore';
import { sessionCampaign } from '@/lib/funnel';
import { itemsFromTier, isEquipmentItem, type EquipmentItem } from '@/lib/equipment';
import { trackEvent } from '@/lib/analytics';
import { estimateNutritionTargets, calculateBmi, estimateWeightGoalTimeline, isMinor, type NutritionTargets, type WeightGoalTimeline } from '@/lib/tdee';
import { lbsToKg, kgToLbs, cmToFtIn, ftInToCm } from '@/lib/utils';
import { RulerPicker } from '@/components/ui/RulerPicker';
import { funnelHit } from '@/lib/funnel';
import { MOCK_PROGRAMS, pickBestProgram } from '@/lib/programs';
import { buildProgramMarketing, type ProgramMarketing } from '@/lib/programMarketing';
import type { MatchedProgram } from '@/lib/programMatch';
import { goalFromWeight } from '@/lib/goalFromWeight';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Medallion } from '@/components/dashboard/Medallion';
import { BrandSplash } from '@/components/ui/BrandSplash';
import { HealthSources } from '@/components/nutrition/HealthSources';
import type { FitnessGoal, ExperienceLevel, EquipmentType, OnboardingData, BiologicalSex, MedicalHistoryAnswers } from '@/types';
import {
  EXPERIENCE_CHOICES, BLOCKERS, PRIORITIES, BODY_TYPES, PROBLEM_AREAS,
  isTrainingFor, isBlocker, isPriority, isBodyType, cleanProblemAreas, intelBreakFor, intakePercent,
  type TrainingFor, type Blocker, type Priority, type BodyType, type ProblemArea, type OfferWords,
} from '@/lib/onboardingIntake';
import { AREAS, type AreaId } from '@/lib/aiProgram';
import { SESSION_MINUTES, isSessionMinutes, cleanAreas, areaLabel, SESSION_SLACK_MINUTES, type SessionMinutes } from '@/lib/sessionFit';
import { whyThisFits, shortProgramName } from '@/lib/onboardingIntake';
import { RevealOffer } from './RevealOffer';
import { fetchAhead } from '@/lib/demo3d/ahead';
import { savedDemoSex } from '@/components/workout/ExerciseDemo';
import { MakeItYours, buildCards, liveSwaps } from './MakeItYours';
import type { SwapMap, WeekDay } from '@/lib/programSwaps';
import { saveProgramSwaps } from '@/lib/programSwapsStore';
import { buyPackage, preloadPackages, type StorePackage } from '@/lib/native/purchases';
import { storeSignupMarker, storeOnboardingEnabled } from '@/lib/native/billing';

// ─── Step data ────────────────────────────────────────────────────────────────

const GOALS: { value: FitnessGoal; label: string; sub: string; icon: React.ElementType; art: string }[] = [
  // Everyday goals first. The test option still routes to the endurance
  // programs (SAS, Commando, Legion), which no other goal reaches.
  { value: 'lose-fat',      label: 'Lose Fat',          sub: 'Burn fat, keep the muscle',         icon: Flame, art: '/home/flame.webp' },
  { value: 'build-muscle',  label: 'Build Muscle',      sub: 'Add size and shape',                icon: Dumbbell, art: '/home/hero.webp' },
  { value: 'recomposition', label: 'Get Lean & Toned',  sub: 'Lose fat and build muscle together', icon: RefreshCw, art: '/home/mountain.webp' },
  { value: 'strength',      label: 'Get Stronger',      sub: 'Lift more, own the big lifts',      icon: Zap, art: '/home/cards/prwall.webp' },
  { value: 'military-prep', label: 'Improve My Fitness', sub: 'Run further, do more push-ups and pull-ups', icon: Shield, art: '/home/cards/pttest.webp' },
];

// Same three values the matcher has always scored on; the words are the
// situations people recognise themselves in (see lib/onboardingIntake).
const EXPERIENCE: { value: ExperienceLevel; label: string; sub: string }[] = EXPERIENCE_CHOICES;


/**
 * The intake, in order. Step numbers are positions in this list, never
 * literals, so adding or moving a screen cannot silently point a step at
 * the wrong component. The matcher's inputs (goal, experience, days,
 * equipment, biometrics) are unchanged; the added screens are saved to the
 * profile and used for the reveal copy only.
 */
type StepId = 'name' | 'body' | 'you' | 'goal' | 'areas' | 'experience' | 'days' | 'equipment' | 'break' | 'blocker' | 'priority' | 'height' | 'weight' | 'goalweight' | 'protect' | 'minutes' | 'analysing' | 'email';
// Goal first: it is the thing the visitor came for, and answering it is
// the first small commitment. Everything the matcher needs is still asked.
//
// Body type, problem areas, blocker and priority are no longer asked here.
// None of them reaches the matcher (see the /api/public/match-program
// payload), so they were four screens between a stranger and their program
// that changed nothing about it. (They were asked on the dashboard for a
// while, in a "Sharpen your plan" card; that is gone too, since the answers
// changed nothing in a written program.) The step renderers stay so a draft
// or profile that already holds an answer keeps it.
// The order a new visitor goes through: first name, then one question per
// screen, a look at what tracking gives them, the "building" screen, and
// then the offer, which is where the email and password are asked. The email
// used to be its own screen before the offer; it was the biggest drop-off in
// the quiz and is now asked once, beside the password.
const STEPS_ANON: StepId[] = ['name', 'goal', 'experience', 'you', 'height', 'weight', 'goalweight', 'days', 'equipment', 'protect', 'minutes', 'analysing'];
// Already signed in (resuming an unfinished quiz): no email step, and the
// program is generated from the last screen exactly as before.
const STEPS_AUTHED: StepId[] = ['goal', 'you', 'experience', 'days', 'equipment', 'protect', 'minutes', 'break', 'height', 'weight', 'goalweight'];

// 2 (and 1) deliberately excluded — zero programs in the catalog are built
// for that few days/week, so offering it just set an expectation the
// matcher could never actually meet exactly. 3 stays: real programs exist
// for it (Beginner Full Body, Alpha Bulk).
const DAYS = [3, 4, 5, 6];

/** What to tell someone whose store purchase failed, with the store's own reason so a screenshot says what went wrong. */
function purchaseErrorText(e: unknown): string {
  const why = String((e as { code?: string | number; message?: string })?.code ?? (e as { message?: string })?.message ?? '').slice(0, 60);
  return `The purchase did not go through and you have not been charged. Tap the button to try again.${why ? ` (Code: ${why})` : ''}`;
}

/** The goal-weight timeline; none for an under-18 aiming to lose weight, who is given no calorie deficit (lib/tdee isMinor). */
function goalTimelineFor(age: number, weightKg: number, targetKg: number): WeightGoalTimeline | null {
  const t = estimateWeightGoalTimeline(weightKg, targetKg);
  return isMinor(age) && t.direction === 'lose' ? null : t;
}

// The Terms, the sign-up wording and the Play listing all say 13+ (under 18
// with a parent or guardian's permission). Keep them in step.
const MIN_AGE = 13;

/**
 * Pounds and feet for visitors whose phone or browser is set to the US or
 * Canada (the two main markets), kg and cm for everyone else. Before this
 * every visitor started on kg/cm: an American typing "180" got a 180 kg
 * profile (it is inside the accepted range) and calorie targets to match.
 * A saved draft always wins over this guess.
 */
function localeUnits(): { weight: 'kg' | 'lbs'; height: 'cm' | 'ftin' } {
  try {
    const langs = [navigator.language, ...(navigator.languages ?? [])].filter(Boolean).map((l) => l.toUpperCase());
    if (langs.some((l) => /-(US|CA)\b/.test(l))) return { weight: 'lbs', height: 'ftin' };
    if (langs.some((l) => /-(GB|IE)\b/.test(l))) return { weight: 'kg', height: 'ftin' };
  } catch { /* no navigator (server render) */ }
  return { weight: 'kg', height: 'cm' };
}

/** Age brackets for the one-tap age step; `mid` is what the matcher and calorie targets use. */
const AGE_BRACKETS = [
  { label: '18–24', min: 18, max: 24, mid: 21 },
  { label: '25–34', min: 25, max: 34, mid: 29 },
  { label: '35–44', min: 35, max: 44, mid: 39 },
  { label: '45–54', min: 45, max: 54, mid: 49 },
  { label: '55+', min: 55, max: 100, mid: 58 },
];

/** Steps that advance on a tap. None now: every screen moves on with Continue. */
const TAP_STEPS = new Set<StepId>([]);

// ─── Component ────────────────────────────────────────────────────────────────


export default function OnboardingPage() {
  return (
    <Suspense fallback={<BrandSplash />}>
      <OnboardingPageInner />
    </Suspense>
  );
}

// Auto-saved so an interrupted quiz (tab closed, connection dropped, app
// backgrounded) can resume where it left off instead of forcing a full
// redo — losing everything already answered (including the health
// screening) is exactly what made an abandoned mid-flow account look like
// a data-loss bug rather than an incomplete signup. Password/
// confirmPassword are deliberately never included — a plaintext password
// has no business sitting in localStorage.
const ONBOARDING_DRAFT_KEY = 'wf_onboarding_draft';

interface OnboardingDraft {
  step: number;
  /** Saved while the goal question was left out, so `step` counts without it. */
  goalSkipped?: boolean;
  goal: FitnessGoal | null;
  experience: ExperienceLevel | null;
  trainingDays: number | null;
  equipment: EquipmentType | null;
  equipmentItems: EquipmentItem[];
  limitations: string;
  sex: BiologicalSex | null;
  age: string;
  heightCm: string;
  weightKg: string;
  targetWeightKg: string;
  weightUnit: 'kg' | 'lbs';
  heightUnit: 'cm' | 'ftin';
  medicalHistory: MedicalHistoryAnswers;
  name: string;
  email: string;
  trainingFor: TrainingFor | null;
  bodyType: BodyType | null;
  problemAreas: ProblemArea[];
  blocker: Blocker | null;
  /** Body areas to protect; null until the screen has been answered (an empty list means "nothing"). */
  avoidAreas: AreaId[] | null;
  sessionMinutes: SessionMinutes | null;
  priority: Priority | null;
  /** Swaps made on the "Make it yours" cards, per program, until the account exists. */
  swaps?: Record<string, SwapMap>;
}

function loadOnboardingDraft(): Partial<OnboardingDraft> {
  try {
    const raw = localStorage.getItem(ONBOARDING_DRAFT_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function clearOnboardingDraft() {
  try { localStorage.removeItem(ONBOARDING_DRAFT_KEY); } catch { /* ignore */ }
}

function OnboardingPageInner() {
  const { user, loading: authLoading, refreshProfile } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  // In the phone apps the way back from the first question is the intro; on the web, the home page.
  const [inApp, setInApp] = useState(false);
  useEffect(() => { setInApp(navigator.userAgent.includes('WarfareFitnessNative')); }, []);

  // Counted as a visit, once per session. The site menu used to do this
  // from above the quiz; with the menu gone from onboarding the count is kept
  // here, so the funnel still has "visited" for people who land on the quiz.
  useEffect(() => { funnelHit('visit'); }, []);

  // Read once per mount — every field below seeds its initial value from
  // this instead of each calling localStorage separately.
  const [draft] = useState(loadOnboardingDraft);

  // Clamped, never trusted raw. A draft is a localStorage value written by an
  // OLDER build of this page, and the step count here has shrunk twice now
  // (11 -> 9 when health screening and lifestyle habits moved to the coaching
  // application, 9 -> 8 when "Any limitations?" was removed). A visitor who
  // was part-way through when either shipped comes back holding a step index
  // that no longer has a matching render block — a blank card under a
  // "Step 9 of 8" counter, with Continue doing nothing. Clamping on restore
  // drops them on the last real step instead. MAX_STEP_INDEX is the highest
  // index any configuration can reach (the email step); the effect below
  // tightens it once needsAccount resolves and the true TOTAL_STEPS is known.
  const MAX_STEP_INDEX = STEPS_ANON.length - 1;
  // The goal question is dropped for anyone who already answered it: on /start,
  // on a home page goal card, or by choosing a program (its page sends one).
  const [skipGoal] = useState(() => {
    const qGoal = searchParams.get('goal');
    return !!qGoal && GOALS.some((g) => g.value === qGoal);
  });
  const [step, setStep] = useState(() => {
    // A draft saved with the goal question in the list and reopened without it
    // (or the other way round) is one place out; move it to the same question.
    const goalAt = STEPS_ANON.indexOf('goal');
    let at = draft.step ?? 0;
    if (skipGoal && !draft.goalSkipped && at > goalAt) at -= 1;
    if (!skipGoal && draft.goalSkipped && at >= goalAt) at += 1;
    return Math.max(0, Math.min(MAX_STEP_INDEX, at));
  });
  const [goal, setGoal] = useState<FitnessGoal | null>(draft.goal ?? null);
  const [experience, setExperience] = useState<ExperienceLevel | null>(draft.experience ?? null);
  const [trainingDays, setTrainingDays] = useState<number | null>(draft.trainingDays ?? null);
  const [equipment, setEquipment] = useState<EquipmentType | null>(draft.equipment ?? null);
  // The detailed kit list saved on the profile. Onboarding asks only where
  // they train (`equipment`, the tier the matcher reads) and fills this from
  // it; Settings lets a member refine it item by item later.
  const [equipmentItems, setEquipmentItems] = useState<EquipmentItem[]>(Array.isArray(draft.equipmentItems) ? draft.equipmentItems.filter(isEquipmentItem) : []);
  // Read-only now that the "Any limitations?" step is gone — nothing in this
  // flow sets it any more. Kept (rather than deleted) so a draft saved before
  // that step was removed still carries its answer through to the profile
  // instead of silently dropping it on resume.
  const [limitations] = useState(draft.limitations ?? '');
  const [sex, setSex] = useState<BiologicalSex | null>(draft.sex ?? null);
  const [age, setAge] = useState(draft.age ?? '');
  const [heightCm, setHeightCm] = useState(draft.heightCm ?? '');
  const [weightKg, setWeightKg] = useState(draft.weightKg ?? '');
  const [targetWeightKg, setTargetWeightKg] = useState(draft.targetWeightKg ?? '');
  // A draft that has not reached the biometrics step yet carries the old
  // kg/cm default rather than a choice, so the locale guess still applies.
  const draftHasBody = !!(draft.weightKg || draft.heightCm);
  const [weightUnit, setWeightUnit] = useState<'kg' | 'lbs'>(() => (draftHasBody && draft.weightUnit) || localeUnits().weight);
  const [heightUnit, setHeightUnit] = useState<'cm' | 'ftin'>(() => (draftHasBody && draft.heightUnit) || localeUnits().height);
  const [medicalHistory, setMedicalHistory] = useState<MedicalHistoryAnswers>(draft.medicalHistory ?? {});
  const [name, setName] = useState(draft.name ?? '');
  const [email, setEmail] = useState(draft.email ?? '');
  const [password, setPassword] = useState('');
  const [trainingFor] = useState<TrainingFor | null>(isTrainingFor(draft.trainingFor) ? draft.trainingFor : null);
  const [bodyType, setBodyType] = useState<BodyType | null>(isBodyType(draft.bodyType) ? draft.bodyType : null);
  const [problemAreas, setProblemAreas] = useState<ProblemArea[]>(cleanProblemAreas(draft.problemAreas));
  const [blocker, setBlocker] = useState<Blocker | null>(isBlocker(draft.blocker) ? draft.blocker : null);
  const [avoidAreas, setAvoidAreas] = useState<AreaId[] | null>(Array.isArray(draft.avoidAreas) ? cleanAreas(draft.avoidAreas) : null);
  const [sessionMinutes, setSessionMinutes] = useState<SessionMinutes | null>(isSessionMinutes(draft.sessionMinutes) ? draft.sessionMinutes : null);
  const [priority, setPriority] = useState<Priority | null>(isPriority(draft.priority) ? draft.priority : null);
  // 'quiz' is the steps; 'reveal' is the match-and-offer page shown after
  // the email step and before any account exists. A reload lands back on
  // the email step with every answer intact.
  const [phase, setPhase] = useState<'quiz' | 'reveal'>('quiz');
  // The matched program is laid out on a screen of its own before the offer.
  const [briefSeen, setBriefSeen] = useState(false);
  // Then "Make it yours": week 1 on cards, before the offer.
  const [yoursSeen, setYoursSeen] = useState(false);
  const [swaps, setSwaps] = useState<Record<string, SwapMap>>(draft.swaps ?? {});
  const [weekById, setWeekById] = useState<Record<string, WeekDay[] | 'failed'>>({});
  // What the reveal's button asked for. Read after the account is created
  // so the person goes straight to the checkout they pressed, not the
  // dashboard.
  const pendingCheckoutRef = useRef<{ planId: string; months: 1 | 3 | 6 | 12 } | null>(null);
  // The same thing inside the phone apps: the store package chosen on the
  // reveal, bought through the App Store / Google Play once the account exists.
  const pendingStoreRef = useRef<StorePackage | null>(null);
  // True once the account and its program exist but nothing has been paid yet
  // (store sheet closed, or a payment that failed): the offer stays up and its
  // button retries the payment alone.
  const [accountReady, setAccountReady] = useState(false);
  // One account creation at a time: a second press while signUp is in
  // flight would call signUp again and fail with email-already-in-use for
  // the account the first press is still creating.
  const finishingRef = useRef(false);
  // OnboardingComplete fires once per person, whichever exit they take.
  const completeTrackedRef = useRef(false);
  // The email step writes a lead; backing out and pressing again must not
  // write a second row for the same address.
  const leadSentForRef = useRef<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'generating' | 'saving' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [revealProgram, setRevealProgram] = useState<{ name: string; description: string; weeks: number; ongoing?: boolean; daysPerWeek: number; marketing?: ProgramMarketing } | null>(null);
  const [revealNutrition, setRevealNutrition] = useState<(NutritionTargets & { goalLabel: string; rationale: string }) | null>(null);
  const [revealTimeline, setRevealTimeline] = useState<WeightGoalTimeline | null>(null);
  // Snapshots taken once, at mount — whether this visitor already answered
  // sex and/or age (the landing page's quick-start box only asks sex now;
  // age is asked here instead — but /register's own form still sends both,
  // and either can arrive independently). Deliberately NOT reactive to the
  // live sex/age state: step 0's quick picker below uses these (not
  // sexAgeAnswered) to decide which parts of itself to render, so it
  // doesn't vanish out from under someone mid-keystroke the instant their
  // typed age crosses into the valid 13-100 range.
  const [hadPrefilledSex] = useState(() => {
    const qSex = searchParams.get('sex');
    return qSex === 'male' || qSex === 'female';
  });
  const [hadPrefilledAge] = useState(() => {
    const qAge = searchParams.get('age');
    return !!qAge && /^\d+$/.test(qAge) && +qAge >= MIN_AGE && +qAge <= 100;
  });

  // Persists every answer as it changes — cheap (localStorage writes are
  // synchronous and tiny) and means a tab close/crash/lost connection at
  // any point loses at most the current keystroke, not the whole quiz.
  // Never includes password/confirmPassword (see loadOnboardingDraft above).
  useEffect(() => {
    try {
      const draftToSave: OnboardingDraft = {
        step, goalSkipped: skipGoal, goal, experience, trainingDays, equipment, equipmentItems, limitations,
        sex, age, heightCm, weightKg, targetWeightKg, weightUnit, heightUnit, medicalHistory,
        name, email, trainingFor, bodyType, problemAreas, blocker, priority, avoidAreas, sessionMinutes, swaps,
      };
      localStorage.setItem(ONBOARDING_DRAFT_KEY, JSON.stringify(draftToSave));
    } catch { /* ignore — e.g. private browsing storage quota */ }
  }, [step, skipGoal, goal, experience, trainingDays, equipment, equipmentItems, limitations, sex, age, heightCm, weightKg, targetWeightKg, weightUnit, heightUnit, medicalHistory, name, email, trainingFor, bodyType, problemAreas, blocker, priority, avoidAreas, sessionMinutes, swaps]);

  // Pre-fills sex/age from the landing page's quick-start selector (now
  // mandatory there — see LandingClient.tsx). Visitors who didn't come
  // through that box (e.g. "New here? Create account" straight from
  // /login) get asked the same quick question here instead, right at step
  // 0 — see StepGoal below — rather than only much later on the full
  // "About You" step. Either way, once sex/age are answered they're never
  // asked again (sexAgeAnswered, derived below) — asking the same question
  // twice read as the app not listening, not as thoroughness.
  useEffect(() => {
    const qSex = searchParams.get('sex');
    const qAge = searchParams.get('age');
    const validSex = qSex === 'male' || qSex === 'female';
    const validAge = !!qAge && /^\d+$/.test(qAge) && +qAge >= MIN_AGE && +qAge <= 100;
    if (validSex) setSex(qSex);
    if (validAge) setAge(qAge!);
    // A goal card on the landing page opens the quiz with that goal picked.
    const qGoal = searchParams.get('goal');
    if (qGoal && GOALS.some((g) => g.value === qGoal)) setGoal(qGoal as FitnessGoal);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A program picked directly on the landing page's catalog (via
  // ?programId=X) — honored as-is instead of being silently overridden by
  // the AI matcher below. The quiz still runs and still saves goal/
  // biometrics/equipment for nutrition targets and other features; it just
  // doesn't get to pick a *different* program than the one this visitor
  // deliberately chose.
  const preselectedProgramId = searchParams.get('programId');
  // From a shared program link (?ref=CODE) — see ShareProgramButton and
  // /api/referral/join. Read once here alongside the other preselected
  // params for the same reason preselectedProgramId is: captured from the
  // URL at mount, not re-read live, so it survives however many steps and
  // re-renders happen between landing here and finishing the quiz.
  const referralCode = searchParams.get('ref');
  // Carries the pricing-card the visitor actually clicked on the landing
  // page through signup + the quiz, so "Let's Go" lands them in the
  // checkout they picked instead of forgetting it and dropping them on the
  // free dashboard with no prompt to ever pay.
  const preselectedPlanId = searchParams.get('planId');
  const preselectedCoachingPlanId = searchParams.get('coachingPlanId');

  // Quiz runs fully anonymously — no account required to start. The account
  // is only created at the very last step, once someone has already
  // invested the time answering everything else (the same order most
  // high-converting fitness quiz funnels use, since asking for an email
  // after real engagement converts far better than gating the quiz behind
  // signup). If someone arrives here already logged in (e.g. redirected by
  // the app because their onboarding was left incomplete), the account step
  // is skipped entirely since there's nothing left to create.
  //
  // Frozen once auth state is actually known, not recomputed live from
  // `user` on every render — the account gets created at ACCOUNT_STEP (the
  // last step), and the instant that signup succeeds, `user` flips from
  // null to truthy mid-flow, which flipped `needsAccount` false and shrank
  // TOTAL_STEPS from 11 to 10 without `step` (still 10, i.e. "step 11")
  // ever adjusting — showing "Step 11 of 10" for the rest of that render.
  //
  // Can't just capture `!user` in a useState initializer on first render:
  // Firebase's onAuthStateChanged is always async, so `user` is guaranteed
  // null on this component's very first render even for an ALREADY signed-in
  // visitor (e.g. redirected here mid-onboarding) — that would permanently
  // lock needsAccount to true and make handleFinish() call signUp() again
  // for an already-authenticated user instead of reusing them, creating a
  // second account. Resolved once via effect, gated on authLoading having
  // actually finished (the `authLoading` early-return below also blocks
  // rendering the real quiz body until this has a value, so there's no
  // visible flash defaulting to the wrong step count either).
  const [needsAccount, setNeedsAccount] = useState<boolean | null>(null);
  // Consent for the quiz-abandon emails. Ticked by default and one tap to
  // untick; recorded server-side with its timestamp (see /api/onboarding/lead).
  const [marketingOptIn, setMarketingOptIn] = useState(true);
  useEffect(() => {
    if (!authLoading && needsAccount === null) setNeedsAccount(!user);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading]);
  // Health screening and lifestyle habits used to sit at steps 7 and 8 —
  // fifteen mandatory Yes/No medical questions between signup and the app,
  // and by far the heaviest part of this flow. They've moved to the 1:1
  // coaching application, where a human trainer actually reads them.
  //
  // The free-text "Any limitations?" screen that followed them is gone too:
  // it was optional, so the overwhelming majority of users tapped straight
  // past it, and an empty screen between the BMI result and the preferences
  // step is pure drop-off. The `limitations` value itself is still part of
  // the profile and still saved when present (a draft started before this
  // change can carry one) — it just isn't asked for here any more.
  //
  // The BMI result had a whole step to itself and asked nothing. Worse, it
  // was the screen immediately before the account ask, and for a good share
  // of the people this product is for — the forty-somethings the landing
  // page now speaks to — it opened with a red "Obese" label before they had
  // been shown a single thing they were getting. The step even carried its
  // own disclaimer explaining that BMI cannot tell muscle from fat, which is
  // a screen admitting it is not worth a screen. The number is now one quiet
  // line on the biometrics step, where it costs no extra tap.
  // Sex and age have their own screen unless both arrived already answered
  // (landing quick-start box, /register form), in which case asking again
  // reads as not listening. Biometrics still shows them with a "Not you?".
  const skipYou = hadPrefilledSex && hadPrefilledAge;
  // A program's own page sends its goal along with the program: someone who
  // chose Alpha Bulk has already said they want to build muscle.
  // Their goal then follows the weight they want to reach; a goal picked by
  // hand is kept exactly as picked.
  const goalFromProgram = skipGoal && !!searchParams.get('programId');
  const STEPS = useMemo(
    () => (needsAccount === false ? STEPS_AUTHED : STEPS_ANON).filter((id) => (id !== 'you' || !skipYou) && (id !== 'goal' || !skipGoal)),
    [needsAccount, skipYou, skipGoal],
  );
  const TOTAL_STEPS = STEPS.length;
  const stepId: StepId = STEPS[Math.min(step, TOTAL_STEPS - 1)];

  // Prices for the offer screen are fetched while the last questions are
  // still being answered, so the offer opens with its plans already there
  // instead of a "Loading plans…" button. From the body-measurements step on:
  // far enough in that most people who reach it see the offer.
  const nearOffer = stepId === 'days' || stepId === 'equipment' || stepId === 'break' || stepId === 'analysing' || stepId === 'email';
  useEffect(() => {
    if (!nearOffer || needsAccount !== true) return;
    void getMembershipConfig().catch(() => {});
    void getMembershipPlans().catch(() => {});
    if (storeOnboardingEnabled()) preloadPackages();
  }, [nearOffer, needsAccount]);
  // From the live STEPS, not STEPS_ANON: the 'you' step is dropped when sex
  // and age arrived prefilled, which shifts every later index down by one.

  // Second half of the draft clamp above. An already-signed-in visitor has
  // fewer steps (no analysing or email step), so a restored draft sitting on
  // one of those is out of range for them — but needsAccount is null on
  // first render and only resolves after Firebase reports auth state, so the
  // initializer can't know that yet. Runs once needsAccount is known.
  useEffect(() => {
    if (needsAccount === null) return;
    setStep((s) => Math.min(s, TOTAL_STEPS - 1));
  }, [needsAccount, TOTAL_STEPS]);

  // Set the instant signUp() succeeds inside handleFinish, never cleared —
  // `needsAccount` itself is frozen once determined (see its own comment
  // above) and doesn't flip false just because `user` changed mid-flow. If
  // ANYTHING after account creation threw (a peripheral write failing, a
  // network blip) and the user hit "Create Account" again, handleFinish
  // would otherwise call signUp() a second time with the same email/
  // password — which fails with auth/email-already-in-use for an account
  // that already exists and already has every answer this quiz collected,
  // turning a recoverable hiccup into a dead end. Checked first thing in
  // handleFinish to reuse the already-created account instead.
  const createdUserRef = useRef<FirebaseUser | null>(null);


  const ageNum = parseInt(age, 10);
  const heightNum = parseFloat(heightCm);
  const weightNum = parseFloat(weightKg);
  const targetWeightNum = parseFloat(targetWeightKg);
  // Purely reactive — true the moment both are validly set, regardless of
  // whether that happened via the landing page's query params or the quick
  // picker on step 0 below. Drives both "hide the redundant question on the
  // About You step" and "don't block step 0 on it once it's answered."
  const sexAgeAnswered = !!sex && ageNum >= MIN_AGE && ageNum <= 100;
  // Goal weight is mandatory alongside current weight — without both there's
  // no timeline to estimate and no accurate program-duration match, which
  // was the whole point of asking (see estimateWeightGoalTimeline in
  // lib/tdee.ts and the weight-goal scoring bonus in pickBestProgram).
  // Visitors from a program's page are not asked for a goal (skipGoal): it
  // follows the weight they want to reach, so their calories match it.
  useEffect(() => {
    if (!goalFromProgram) return;
    const fromProgram = searchParams.get('goal') as FitnessGoal;
    setGoal(goalFromWeight(weightNum, targetWeightNum, fromProgram));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goalFromProgram, weightNum, targetWeightNum]);
  const biometricsValid = sexAgeAnswered && heightNum >= 100 && heightNum <= 250
    && weightNum >= 30 && weightNum <= 300 && targetWeightNum >= 30 && targetWeightNum <= 300;
  const emailValid = name.trim().length >= 2 && /^\S+@\S+\.\S+$/.test(email);
  const accountValidWith = (pw: string) => emailValid && pw.length >= 8;

  const canAdvanceById: Record<StepId, boolean> = {
    name: name.trim().length >= 2,
    body: !!bodyType,
    you: sexAgeAnswered,
    goal: !!goal,
    areas: problemAreas.length > 0,
    experience: !!experience,
    days: !!trainingDays,
    equipment: !!equipment,
    protect: avoidAreas !== null,
    minutes: !!sessionMinutes,
    break: true,
    blocker: !!blocker,
    priority: !!priority,
    height: sexAgeAnswered && heightNum >= 100 && heightNum <= 250,
    weight: weightNum >= 30 && weightNum <= 300,
    goalweight: biometricsValid,
    analysing: true,
    email: emailValid,
  };
  const canAdvance = canAdvanceById[stepId];

  // One event per step reached. Until this existed the funnel had exactly
  // one signal between landing and dashboard (sign_up), so "where does
  // onboarding lose people" was unanswerable.
  useEffect(() => {
    // Question 1 is not counted on page load: link previews, crawlers and
    // bounced taps all load this page, and each one read as "started the
    // quiz" while never answering anything. Question 1 counts once the
    // person answers it and step 2 renders (the backfill in trackEvent
    // stamps q1 then). Every later step still counts as it is reached.
    if (step === 0) return;
    trackEvent('OnboardingStep', { step: step + 1, of: TOTAL_STEPS });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  /**
   * The matched program, fetched BEFORE the account exists.
   *
   * This flow used to ask for a name, an email and a password and only then
   * say which program the answers had earned. That is the hardest ask in the
   * funnel placed before anything has been given back — the visitor is
   * paying a price for something they have not been shown.
   *
   * So the match is now fetched the moment the questions are done and shown
   * on the account step itself. Same number of screens, same fields; the
   * difference is that the ask is now "save this" rather than "sign up to
   * find out".
   *
   * /api/public/match-program shares its matcher with the authenticated
   * assignment route, and handleFinish enrolls THIS id rather than matching
   * a second time, so the program named here is the program that lands.
   */
  const [previewProgram, setPreviewProgram] = useState<MatchedProgram | null>(null);
  const [previewState, setPreviewState] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  // The match plus its runners-up, best first. previewProgram is whichever
  // of these the visitor currently has selected — the top one unless they
  // tapped an alternative — and it is what gets enrolled.
  const [previewOptions, setPreviewOptions] = useState<MatchedProgram[]>([]);
  // Guards against the fetch firing again on every keystroke in the account
  // form, and against a second run when someone steps back and forward.
  const previewKeyRef = useRef<string | null>(null);

  useEffect(() => {
    // From the analysing screen onward, and only when there is something to
    // match — so the reveal already has its answer when it opens.
    if (!needsAccount) return;
    if (stepId !== 'analysing' && stepId !== 'email' && phase !== 'reveal') return;
    if (!goal || !experience || !trainingDays || !equipment) return;
    // Someone who picked a specific program on the landing page already
    // knows what they are getting. The list is still fetched, but only to
    // name THEIR program on the offer (see below), never a different match.

    const timeline = biometricsValid ? goalTimelineFor(ageNum, weightNum, targetWeightNum) : null;
    const payload = {
      goal, experience, trainingDays,
      sex: sex ?? undefined,
      equipment: equipment ?? undefined,
      estimatedWeeksToGoal: timeline?.weeksToGoal ?? undefined,
      age: Number.isFinite(ageNum) ? ageNum : undefined,
      sessionMinutes: sessionMinutes ?? undefined,
    };
    const key = JSON.stringify(payload);
    if (previewKeyRef.current === key) return;
    previewKeyRef.current = key;

    // An answer is used if it is still the answer to the current question.
    // This used to be a flag cleared whenever the effect re-ran, and moving
    // from the building screen to the offer re-runs it: a match that came
    // back a moment after that was thrown away, and the offer sat on
    // "Matching you to a program…" for good.
    const current = () => previewKeyRef.current === key;
    setPreviewState('loading');
    // New answers, new match. Clear the old one now rather than on success:
    // if this request fails, or the visitor finishes before it returns, the
    // enrolment path below must not fall back to a program matched for
    // answers they have since changed.
    setPreviewProgram(null);
    setPreviewOptions([]);
    fetch('/api/public/match-program', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { program?: MatchedProgram }) => {
        if (!current()) return;
        if (d.program) {
          // alternatives is split off here so it never travels with the
          // selected program into enrolment.
          const { alternatives = [], all, ...top } = d.program;
          if (preselectedProgramId) {
            // The offer names the program they came for, whatever the quiz answers would have matched.
            const chosen = [top, ...(all ?? []), ...alternatives].find((x) => x.id === preselectedProgramId);
            if (chosen) { setPreviewProgram(chosen); setPreviewOptions([chosen]); setPreviewState('ready'); }
            else { setPreviewState('failed'); setPreviewProgram(null); setPreviewOptions([]); }
            return;
          }
          setPreviewProgram(top);
          // Every program, recommendation first; the member chooses from these.
          setPreviewOptions(all?.length ? all : [top, ...alternatives]);
          setPreviewState('ready');
        }
        else { setPreviewState('failed'); setPreviewProgram(null); setPreviewOptions([]); }
      })
      .catch(() => {
        // Never fatal. The account form stands on its own; it just loses the
        // headline above it, which is exactly how this screen worked before.
        if (current()) { setPreviewState('failed'); setPreviewProgram(null); setPreviewOptions([]); previewKeyRef.current = null; }
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepId, phase, needsAccount, goal, experience, trainingDays, equipment, sex, biometricsValid, weightNum, targetWeightNum, sessionMinutes]);

  // Week 1 of the selected program, fetched while it is being looked at so
  // "Make it yours" opens with it. Never fatal: without it that screen is skipped.
  const pickedId = previewProgram?.id;
  const weekKey = pickedId ? `${pickedId}:${equipment ?? ''}` : '';
  useEffect(() => {
    if (!needsAccount || !pickedId || !equipment || weekById[weekKey]) return;
    let alive = true;
    const save = (v: WeekDay[] | 'failed') => { if (alive) setWeekById((w) => ({ ...w, [weekKey]: v })); };
    const stop = new AbortController();
    const late = setTimeout(() => stop.abort(), 8000);
    const t = setTimeout(() => {
      fetch(`/api/public/program-week?id=${encodeURIComponent(pickedId)}&equipment=${equipment}`, { signal: stop.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((d: { days?: WeekDay[] }) => save(d.days?.length ? d.days : 'failed'))
        .catch(() => save('failed'));
    }, 150);
    return () => { alive = false; clearTimeout(t); clearTimeout(late); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsAccount, weekKey]);
  const protectAreas = useMemo(() => avoidAreas ?? [], [avoidAreas]);
  const pickedWeek = weekKey ? weekById[weekKey] : undefined;
  const mySwaps = pickedId ? liveSwaps(Array.isArray(pickedWeek) ? pickedWeek : undefined, protectAreas, swaps[pickedId]) : {};
  // Nothing to swap (or the week could not be loaded): straight on to the offer.
  const canMakeYours = !!previewProgram && pickedWeek !== 'failed' && (!pickedWeek || buildCards(pickedWeek, protectAreas).length > 0);

  // The first 3D demos while the program is still being looked at, so the cards open with them there.
  useEffect(() => {
    if (Array.isArray(pickedWeek)) void fetchAhead(buildCards(pickedWeek, protectAreas).slice(0, 3).map((c) => c.item), savedDemoSex() ?? 'male');
  }, [pickedWeek, protectAreas]);

  // The analysing screen holds for a few seconds while the match request
  // above runs, then moves on by itself. It shows what is being done with
  // the answers; it does not pretend to compute anything it is not.
  useEffect(() => {
    if (stepId !== 'analysing') return;
    const t = setTimeout(() => {
      // For a new visitor this is the last quiz screen: on to the offer.
      if (needsAccount && STEPS[STEPS.length - 1] === 'analysing') {
        trackEvent('OnboardingRevealViewed');
        setError(null);
        setPhase('reveal');
        return;
      }
      setStep((s) => (STEPS[s] === 'analysing' ? Math.min(TOTAL_STEPS - 1, s + 1) : s));
    }, 3600);
    return () => clearTimeout(t);
    // needsAccount is in the list on purpose: someone resuming a saved quiz
    // lands here before sign-in state is known, and the timer must be set
    // again once it is, or this screen would never move on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepId, needsAccount]);

  function go(delta: number) {
    setStep((s) => {
      let next = Math.max(0, Math.min(TOTAL_STEPS - 1, s + delta));
      // The analysing screen moves itself forward; stepping back onto it
      // would bounce the person straight to where they came from.
      if (delta < 0 && STEPS[next] === 'analysing') next = Math.max(0, next - 1);
      return next;
    });
  }

  // Picking an option only selects it; Continue moves on. The quiz used to
  // advance by itself a quarter of a second after a tap, which the owner
  // found annoying: a mis-tap was gone before it could be corrected.
  function selectAndAdvance(_fromStep: number, apply: () => void) {
    apply();
  }

  // The screen is as tall as what is actually visible. On an iPhone the
  // keyboard slides over the page without resizing it, which left Continue
  // hidden underneath; the visual viewport is the part above the keyboard,
  // so sizing the screen to it puts the button directly on top of the keys.
  const [vv, setVv] = useState<{ h: number; top: number } | null>(null);
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const read = () => setVv({ h: Math.round(v.height), top: Math.round(v.offsetTop) });
    read();
    v.addEventListener('resize', read);
    v.addEventListener('scroll', read);
    return () => { v.removeEventListener('resize', read); v.removeEventListener('scroll', read); };
  }, []);

  /**
   * The offline path, when /api/ai/recommend-program cannot be reached.
   *
   * Calls pickBestProgram — the SAME function the API route calls — rather
   * than a local re-implementation of it. There used to be a copy here that
   * claimed to mirror it and had silently fallen behind: it scored on goal,
   * level, days and duration only, with no sex and no equipment handling.
   * pickBestProgram hard-excludes a program whose targetGender
   * contradicts the member's, because without that filter every man who
   * picked Build Muscle as a beginner training 4-5 days was handed Valkyrie,
   * the women's program, in 8 of 96 onboarding combinations.
   *
   * So the copy put people in the wrong program precisely when something else
   * had already gone wrong — and on the entry tier a wrong program is not a
   * tap to fix, it is a paywall. One matcher, no drift.
   */
  function fallbackRecommendProgram(estimatedWeeksToGoal?: number): typeof MOCK_PROGRAMS[0] {
    // Returns null only for an empty pool, which MOCK_PROGRAMS never is —
    // the coalesce is for the type, not for a case that can happen.
    return pickBestProgram(
      MOCK_PROGRAMS,
      goal!,
      experience!,
      trainingDays ?? 3,
      sex ?? undefined,
      equipment ?? undefined,
      estimatedWeeksToGoal,
      Number.isFinite(ageNum) ? ageNum : undefined,
      sessionMinutes ?? undefined,
    ) ?? MOCK_PROGRAMS[0];
  }

  async function handleFinish(pwOverride?: string) {
    if (finishingRef.current) return;
    finishingRef.current = true;
    try {
      await handleFinishInner(pwOverride);
    } finally {
      finishingRef.current = false;
    }
  }

  async function handleFinishInner(pwOverride?: string) {
    const pw = pwOverride ?? password;
    // These early-return guards used to fail completely silently — no error
    // shown, button just did nothing. If a user hit this state (e.g. left
    // Confirm password empty, which alone makes accountValid false with no
    // visible field error since the mismatch warning only fires once both
    // fields have something typed), it looked exactly like a broken button.
    if (!goal || !experience || !trainingDays || !equipment) {
      setError('Something went missing earlier in the quiz — please go back and check every step.');
      return;
    }
    if (needsAccount && !accountValidWith(pw)) {
      setError(
        !name.trim() || name.trim().length < 2 ? 'Enter your name (at least 2 characters).' :
        !/^\S+@\S+\.\S+$/.test(email) ? 'Enter a valid email address.' :
        'Password must be at least 8 characters.'
      );
      return;
    }
    setError(null);
    setErrorCode(null);
    setStatus('generating');

    try {
      // Account is created right here — the last possible moment — so
      // nothing above this point has ever required signing up. If this
      // throws (e.g. email already registered), status resets to idle and
      // the user lands back on the account step with every other answer
      // still intact, not a blank quiz.
      let activeUser: FirebaseUser;
      if (createdUserRef.current) {
        activeUser = createdUserRef.current;
      } else if (needsAccount) {
        activeUser = await signUp(email.trim(), pw, name.trim(), weightUnit);
        createdUserRef.current = activeUser;
        trackEvent('CompleteRegistration');
      } else {
        activeUser = user!;
      }

      const biometricsPayload = biometricsValid ? { sex: sex!, age: ageNum, heightCm: heightNum, weightKg: weightNum } : undefined;
      const authToken = await getIdToken(activeUser);

      // Weight-goal timeline — drives both the program-duration match below
      // and the "you'll reach your goal in X months" reveal message. Only
      // computable when biometrics passed validation (both weights present).
      const timeline = biometricsValid ? goalTimelineFor(ageNum, weightNum, targetWeightNum) : null;
      if (timeline) setRevealTimeline(timeline);

      // Everything below is independent — none of these depend on each
      // other's result — so they run concurrently instead of one after
      // another. The old sequential version (AI program call, then wait,
      // then a second AI call for nutrition, then wait, then save, then
      // wait...) is exactly what made onboarding feel like it took 30
      // seconds: network + LLM latency stacking up serially instead of
      // overlapping.

      // Program: assign the best-fit existing program (admin-created, or
      // the seed library if none exist yet) rather than generating one from
      // scratch — see /api/ai/recommend-program. Falls back to a local
      // match against the seed library if the request itself fails, so
      // onboarding never blocks a new user from finishing.
      const programTask = (async () => {
        let program: { id: string; name: string; description: string; weeks: number; ongoing?: boolean; daysPerWeek: number; marketing?: ProgramMarketing } | null = null;

        // If this visitor picked a specific program on the landing page's
        // catalog, honor that choice as-is instead of letting the AI matcher
        // below silently override it with a different program.
        if (preselectedProgramId) {
          try {
            const resolved = await resolveProgram(preselectedProgramId);
            // A 1-to-1 coaching program cannot be picked through a link:
            // fall through to the normal match instead.
            if (resolved && !isCoachingProgram(resolved)) {
              program = { id: resolved.id, name: resolved.name, description: resolved.description, weeks: resolved.weeks, ongoing: resolved.ongoing === true, daysPerWeek: resolved.daysPerWeek, marketing: buildProgramMarketing(resolved) };
            }
          } catch {
            // fall through to AI matching / local fallback below
          }
        }

        // The program already shown on the account step, enrolled as-is.
        // Matching a second time here would risk naming one program on the
        // signup screen and handing over another — the answers are the same,
        // but a program published or unpublished in between is all it would
        // take. What they were shown is what they get.
        if (!program && previewProgram) {
          program = previewProgram;
        }

        if (!program) {
          try {
            const res = await fetch('/api/ai/recommend-program', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
              body: JSON.stringify({
                goal, experience, trainingDays,
                sex: sex ?? undefined,
                equipment: equipment ?? undefined,
                estimatedWeeksToGoal: timeline?.weeksToGoal ?? undefined,
                age: Number.isFinite(ageNum) ? ageNum : undefined,
                sessionMinutes: sessionMinutes ?? undefined,
              }),
            });
            if (!res.ok) throw new Error('Program assignment unavailable');
            const { program: matched } = await res.json();
            const { alternatives: _alts, ...top } = matched as MatchedProgram;
            void _alts;
            program = top;
          } catch {
            const seed = fallbackRecommendProgram(timeline?.weeksToGoal ?? undefined);
            program = { id: seed.id, name: seed.name, description: seed.description, weeks: seed.weeks, ongoing: seed.ongoing === true, daysPerWeek: seed.daysPerWeek, marketing: buildProgramMarketing(seed) };
          }
        }
        const finalProgram = program!;
        try {
          await enrollInProgram(activeUser.uid, {
            id: finalProgram.id, name: finalProgram.name, weeks: finalProgram.weeks, daysPerWeek: finalProgram.daysPerWeek, ongoing: finalProgram.ongoing === true,
          });
          setRevealProgram(finalProgram);
          // The swaps made on the cards. Its own try: the program is enrolled
          // either way, and any exercise can still be swapped in a workout.
          const mine = finalProgram.id === pickedId ? mySwaps : {};
          if (Object.keys(mine).length) {
            await saveProgramSwaps(activeUser.uid, finalProgram.id, mine)
              .catch(() => saveProgramSwaps(activeUser.uid, finalProgram.id, mine))
              .catch((err) => console.error('[Onboarding] Saving exercise swaps failed:', err));
          }
        } catch (err) {
          // A preselected (or matched) program can legitimately be
          // members-only/priced — firestore.rules correctly refuses to
          // enroll a brand-new, non-paying account into one. That's
          // expected, not a bug, but it used to take the ENTIRE
          // Promise.all below down with it: nutritionTask/saveTask/
          // weightTask have nothing to do with program access and
          // shouldn't fail just because this one did. Onboarding now
          // finishes without a program instead of leaving the account
          // half-set-up (no goals, onboardingComplete still false) — the
          // user can subscribe/purchase and pick one from /training after.
          console.error('[Onboarding] Program enrollment failed — continuing without one:', err);
        }
      })();

      // Nutrition targets: deterministic math server-side (near-instant,
      // no AI call), falling back to the same calculation done locally if
      // the request itself fails for any reason.
      const nutritionTask = (async () => {
        let nutritionTargets: NutritionTargets & { goalLabel: string; rationale: string };
        try {
          const res = await fetch('/api/ai/nutrition-targets', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ goal, experience, trainingDays, biometrics: biometricsPayload }),
          });
          if (!res.ok) throw new Error('Nutrition target calculation unavailable');
          nutritionTargets = await res.json();
        } catch {
          const local = estimateNutritionTargets(goal, experience, trainingDays, biometricsPayload);
          const goalLabels: Record<FitnessGoal, string> = {
            'military-prep': 'Fitness', 'lose-fat': 'Fat Loss', 'build-muscle': 'Muscle Gain', recomposition: 'Body Recomposition', strength: 'Strength',
          };
          nutritionTargets = { ...local, goalLabel: goalLabels[goal], rationale: '' };
        }
        try {
          await updateUserGoals(activeUser.uid, {
            calories: nutritionTargets.calories,
            protein: nutritionTargets.protein,
            carbs: nutritionTargets.carbs,
            fat: nutritionTargets.fat,
            water: nutritionTargets.water,
          });
          setRevealNutrition(nutritionTargets);
        } catch (err) {
          // Same reasoning as programTask below: a brand-new account should
          // never fail signup entirely over one non-essential write — the
          // user can set nutrition targets from Settings after the fact.
          console.error('[Onboarding] Saving nutrition targets failed — continuing without them:', err);
        }
      })();

      // Save onboarding answers + mark complete — doesn't depend on either
      // AI call above, so it doesn't need to wait for them either.
      const cleanedMedicalHistory = Object.fromEntries(
        Object.entries(medicalHistory).filter(([, v]) => v !== undefined && v !== '')
      ) as MedicalHistoryAnswers;
      const onboardingData: OnboardingData = {
        fitnessGoal: goal,
        experience,
        trainingDays,
        equipment,
        ...(equipmentItems.length ? { equipmentItems } : {}),
        ...(limitations.trim() ? { limitations: limitations.trim() } : {}),
        ...(trainingFor ? { trainingFor } : {}),
        ...(bodyType ? { bodyType } : {}),
        ...(problemAreas.length ? { problemAreas } : {}),
        ...(blocker ? { blocker } : {}),
        ...(priority ? { priority } : {}),
        // An empty list is a real answer ("nothing to protect") and is saved as one.
        ...(avoidAreas ? { avoidAreas } : {}),
        ...(sessionMinutes ? { sessionMinutes } : {}),
        // Sex is kept even when the measurements are incomplete: the dashboard picture and the
        // strength standards use it on its own.
        ...(sex ? { sex } : {}),
        ...(biometricsValid ? { sex: sex!, age: ageNum, heightCm: heightNum, targetWeightKg: targetWeightNum } : {}),
        ...(Object.keys(cleanedMedicalHistory).length > 0 ? { medicalHistory: cleanedMedicalHistory } : {}),
      };
      // onboardingComplete has to actually land, or the account gets stuck
      // in a redirect loop back to /onboarding forever (see AppLayout) — if
      // the full write throws for any reason, fall back to writing just
      // that one boolean by itself (far less likely to hit the same issue,
      // whatever it was) so the account can still reach the app; the rest
      // of the quiz answers can be re-entered from Settings if truly lost,
      // being stuck unable to sign up at all cannot.
      const saveTask = (async (): Promise<boolean> => {
        try {
          // An account made in the app with store billing gets the store's trial, not the no-card one (lib/membership).
          // signUp() already wrote it; repeated for an account made in this run in case that write lost a race.
          const storeSignup = needsAccount ? storeSignupMarker() : {};
          await saveOnboardingData(activeUser.uid, { ...onboardingData, ...storeSignup, onboardingComplete: true });
          return true;
        } catch (err) {
          console.error('[Onboarding] Saving full onboarding data failed — writing onboardingComplete only:', err);
          try {
            await updateUserDoc(activeUser.uid, { onboardingComplete: true, ...(needsAccount ? storeSignupMarker() : {}) });
            return true;
          } catch (fallbackErr) {
            console.error('[Onboarding] onboardingComplete fallback write also failed:', fallbackErr);
            return false;
          }
        }
      })();
      // Weight goal is set once, here, at signup — startedAt/estimatedTargetDate
      // are the fixed reference points the goals page measures ongoing
      // progress against, not recomputed every time weight is logged. Never
      // fatal — a brand-new account shouldn't fail signup entirely over this
      // one non-essential write; weight can be logged from Progress after.
      const nowIso = new Date().toISOString().slice(0, 10);
      const weightTask = !biometricsValid ? Promise.resolve() : updateUserDoc(activeUser.uid, {
        currentWeightKg: weightNum,
        // Already set by signUp() itself for a brand-new account (via the
        // weightUnit arg above) — repeated here too for the needsAccount
        // false path (an already-authenticated user resuming onboarding),
        // whose profile could otherwise be stuck on whatever unit was
        // picked at their ORIGINAL signup, ignoring the choice made here.
        weightUnit,
        weightGoal: {
          startWeightKg: weightNum,
          targetWeightKg: targetWeightNum,
          startedAt: nowIso,
          estimatedTargetDate: timeline && timeline.weeksToGoal > 0
            ? new Date(Date.now() + timeline.weeksToGoal * 7 * 86400000).toISOString().slice(0, 10)
            : nowIso,
          direction: timeline?.direction ?? 'maintain',
        },
      }).catch((err) => {
        console.error('[Onboarding] Saving weight goal failed — continuing without it:', err);
      });

      setStatus('saving');
      // Credits whoever shared this link, if this visitor arrived via one.
      // Independent of every other task here on purpose — a failed credit
      // must never hold up or fail the rest of account creation, so it is
      // wrapped down to `undefined` rather than left to throw into
      // Promise.all. See /api/referral/join for why this is safe to call
      // more than once (idempotent by the joining member's own uid) and why
      // it always resolves 200 even when nothing gets credited.
      const referralTask = !referralCode ? Promise.resolve() : fetch('/api/referral/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ code: referralCode, programId: preselectedProgramId ?? undefined }),
      }).catch(() => {});

      // Partner attribution (the httpOnly wf_ref cookie from a /p/CODE link
      // or ?pref=). Same contract as the referral task: never blocks or
      // fails signup, idempotent, resolves quietly when there is no cookie.
      const partnerTask = fetch('/api/partner/attach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: '{}',
      }).catch(() => {});

      const setup = Promise.all([programTask, nutritionTask, saveTask, weightTask, referralTask, partnerTask]);

      // The reveal's button was an offer with a price, sold by the App Store
      // or Google Play. The account exists now, so the store's sheet is asked
      // for straight away; the program, targets and answers finish saving
      // behind it instead of holding it up.
      const storePkg = pendingStoreRef.current;
      pendingStoreRef.current = null;
      let bought = false;
      let buyError: string | null = null;
      if (storePkg) {
        if (!completeTrackedRef.current) {
          completeTrackedRef.current = true;
          trackEvent('OnboardingComplete', { steps: TOTAL_STEPS, checkout: true });
        }
        try { bought = await buyPackage(activeUser.uid, storePkg); }
        catch (e) { console.error('[Onboarding] store purchase failed:', e); buyError = purchaseErrorText(e); }
      }

      const [, , onboardingSaved] = await setup;

      // ONLY clear the draft once onboardingComplete actually landed. Both
      // the primary write and its fallback swallow their errors so one
      // failure can't abort signup — which meant this used to run
      // unconditionally, wiping every answer even when nothing persisted.
      // AppLayout then bounced the user straight back to /onboarding with a
      // blank quiz and an account that already exists, so retrying the
      // account step gave auth/email-already-in-use: a total dead end.
      // Keeping the draft lets them resume with their answers intact.
      if (onboardingSaved) clearOnboardingDraft();
      // Refresh profile so the app's layout no longer redirects back here.
      await refreshProfile();

      if (storePkg) {
        // Paid (or trial started): straight into the app, nothing in between.
        if (bought) { enterApp(); return; }
        // Sheet closed, or the purchase failed: stay on the offer, account
        // made, ready to tap again. Never a different screen.
        if (buyError) setError(buyError);
        setAccountReady(true);
        setStatus('idle');
        return;
      }
      // A plan or coaching card clicked on the landing page wins over the
      // reveal's default choice: that is the price the person was shown.
      const pending = pendingCheckoutRef.current;
      if (pending || preselectedCoachingPlanId) {
        if (!completeTrackedRef.current) {
          completeTrackedRef.current = true;
          trackEvent('OnboardingComplete', { steps: TOTAL_STEPS, checkout: true });
        }
        const err = preselectedCoachingPlanId
          ? await startCoachingCheckout(activeUser, preselectedCoachingPlanId)
          : await startPlanCheckout(activeUser, pending!.planId, pending!.months);
        if (!err) return; // on its way to the card checkout
        pendingCheckoutRef.current = null;
        setError(err);
        if (needsAccount) { setAccountReady(true); setStatus('idle'); return; }
        setStatus('done');
        return;
      }
      // Came through the offer screen with nothing to pay: into the app.
      if (needsAccount) { enterApp(); return; }
      // Already signed in and finishing the quiz: the summary screen, as before.
      setStatus('done');
    } catch (err: unknown) {
      console.error('[Onboarding] failed:', err);
      const code = (err as { code?: string })?.code;
      const FRIENDLY: Record<string, string> = {
        'auth/email-already-in-use': 'That email already has an account.',
        'auth/weak-password': 'Password is too weak — use at least 8 characters.',
        'auth/invalid-email': 'That email address looks invalid.',
      };
      setErrorCode(code ?? null);
      setError(code && FRIENDLY[code] ? FRIENDLY[code] : (err instanceof Error ? err.message : 'Something went wrong. Please try again.'));
      // If account creation itself failed, jump back to the account step so
      // the error is visible right next to the field that needs fixing
      // rather than wherever the user happened to be scrolled to.
      // The email and password are on the offer screen, so that is where the error is shown.
      if (code?.startsWith('auth/') && needsAccount) setPhase('reveal');
      setStatus('idle');
    }
  }

  /** Into the app once sign-up is finished: the page a shared link asked for, or Home. */
  function enterApp() {
    if (!completeTrackedRef.current) {
      completeTrackedRef.current = true;
      trackEvent('OnboardingComplete', { steps: TOTAL_STEPS });
    }
    const next = searchParams.get('next');
    // Relative paths only; a backslash is read as a slash by browsers.
    router.replace(next && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : '/dashboard');
  }

  /** The offer's button pressed again after the account exists (sheet closed, or a payment that failed): only the payment is retried. */
  async function retryPayment(plan: { id: string; months: 1 | 3 | 6 | 12 } | null, offer: OfferWords, storePackage?: StorePackage | null) {
    const account = createdUserRef.current;
    if (!account || status !== 'idle') return;
    setError(null);
    setStatus('saving');
    try {
      if (offer.kind === 'store' && storePackage) {
        if (await buyPackage(account.uid, storePackage)) { enterApp(); return; }
      } else if (offer.checkout && plan) {
        const err = await startPlanCheckout(account, plan.id, plan.months);
        if (!err) return;
        setError(err);
      } else { enterApp(); return; }
    } catch (e) {
      console.error('[Onboarding] payment retry failed:', e);
      setError(purchaseErrorText(e));
    }
    setStatus('idle');
  }

  // Guards against a fast double-tap on "Let's Go" firing this twice — on
  // touch devices a quick double-press can fire two click events before the
  // first async fetch resolves, which was opening the video modal twice in
  // a row and made the greeting look like it restarted/played twice.
  const proceedingRef = useRef(false);

  async function proceedToApp() {
    if (proceedingRef.current) return;
    proceedingRef.current = true;
    // Onboarding is complete here regardless of which exit follows — Stripe
    // checkout, the welcome video, or straight to the dashboard — so this is
    // the one place the event can fire exactly once for everyone.
    if (!completeTrackedRef.current) {
      completeTrackedRef.current = true;
      trackEvent('OnboardingComplete', { steps: TOTAL_STEPS });
    }
    // Honor whichever pricing card the visitor actually clicked on the
    // landing page — send them straight into that checkout instead of
    // dropping them on the dashboard having forgotten the price they saw.
    if (user && (preselectedPlanId || preselectedCoachingPlanId)) {
      const err = preselectedCoachingPlanId
        ? await startCoachingCheckout(user, preselectedCoachingPlanId)
        : await startPlanCheckout(user, preselectedPlanId!);
      if (!err) return; // navigated to Stripe
      // Reset the double-tap guard — without this, a failed checkout showed
      // the error but left proceedingRef stuck true, so every later tap on
      // "Let's Go" returned at the guard and the button did nothing.
      proceedingRef.current = false;
      setError(err);
      return;
    }
    // The welcome video used to play here. It now fires on entitlement
    // instead (components/ui/WelcomeVideo), because anyone arriving with a
    // plan selected returns from Stripe to /profile and never came back to
    // this screen — the one place it played was the one place paying members
    // skipped. Onboarding just hands over to the app now.
    // A shared link (a challenge, later a product) brings someone here with
    // ?next=; once they have an account they should land on the thing they
    // were sent, not on a dashboard they have to search from. Relative
    // paths only — an absolute URL here would be an open redirect.
    const next = searchParams.get('next');
    // A backslash is read as a slash by browsers, so "/\\evil.com" is "//evil.com".
    router.replace(next && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : '/dashboard');
  }

  const isGenerating = status === 'generating' || status === 'saving';

  // Deliberately gated on `status` ALONE, not `status && revealProgram`.
  // revealProgram is only set once enrollInProgram SUCCEEDS, and that call
  // failing is an expected, documented case (a members-only or priced
  // program legitimately refuses a brand-new non-paying account — see the
  // catch in programTask above). With the old `&& revealProgram` gate, that
  // expected failure fell through to the raw step form with status already
  // 'done' and the draft cleared — no "Let's Go" button, no way forward
  // short of hand-editing the URL, on an account that had already been
  // created. The program-specific blocks below are conditional instead, so
  // the completion screen (nutrition targets, "Let's Go") always renders.
  if (status === 'done') {
    const stats = revealProgram?.marketing?.stats ?? [];
    return (
      <div className="relative isolate min-h-screen bg-background overflow-hidden">
        {/* Same wash the app itself opens on, so the first screen after signup
            already looks like the product rather than a success dialog. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[560px] h-[560px] max-w-[140vw] rounded-full bg-accent/[0.10] blur-3xl" />
          <div
            className="absolute inset-0 opacity-[0.035]"
            style={{
              backgroundImage:
                'linear-gradient(to right, white 1px, transparent 1px), linear-gradient(to bottom, white 1px, transparent 1px)',
              backgroundSize: '56px 56px',
            }}
          />
        </div>

        <div className="mx-auto w-full max-w-md lg:max-w-4xl px-4 py-10 lg:py-14 wf-rise">
          {/* Header. Centered, because it is one short announcement — the
              body below is left-aligned, since centred paragraphs give the
              eye no consistent left edge to return to. */}
          <div className="text-center">
            <Medallion className="mx-auto mb-4 w-14 h-14">
              <PartyPopper className="w-7 h-7" />
            </Medallion>
            <p className="text-[11px] font-bold text-accent uppercase tracking-[0.18em]">
              {revealProgram ? 'Your personalized plan' : "You're all set"}
            </p>
            <h1 className="text-[26px] lg:text-4xl font-black text-white tracking-tight mt-2 text-balance">
              {revealProgram ? revealProgram.name : 'Welcome aboard'}
            </h1>
            {revealProgram?.marketing && (
              <p className="text-white/85 text-[15px] lg:text-base font-medium leading-snug mt-3 max-w-xl mx-auto text-balance">
                {revealProgram.marketing.hook}
              </p>
            )}
            {!revealProgram && (
              <p className="text-text-secondary text-sm leading-relaxed mt-3 max-w-md mx-auto">
                Your profile is ready. Pick the training program you want from the Training tab whenever you&apos;re ready to start.
              </p>
            )}
          </div>

          {/* Two columns from lg up. On a wide screen a single 384px ribbon
              of centred text was most of the problem; on a phone this is the
              same single column it always was. */}
          {/* Two columns of equal height. The timeline used to live inside
              the left one, which made it taller than the right and left the
              pair looking lopsided; it is full width underneath now. */}
          <div className="mt-7 grid gap-4 lg:grid-cols-2">

            {revealProgram && (
              <div className="flex">
                {revealProgram.marketing ? (
                  <Card glass className="p-5 w-full">
                    {/* Two across on a phone. Four across inside a 384px
                        column gave each stat about 80px, so the longer
                        values wrapped or ran off the edge entirely. */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2.5">
                      {stats.map((st) => (
                        <div key={st.label} className="rounded-xl bg-white/[0.04] border border-white/8 px-3 py-2.5">
                          <p className="text-[17px] font-black text-white leading-tight tabular-nums">{st.value}</p>
                          <p className="text-[10px] uppercase tracking-[0.12em] text-text-tertiary mt-1">{st.label}</p>
                        </div>
                      ))}
                    </div>
                    <p className="text-text-secondary text-sm leading-relaxed mt-4">
                      {revealProgram.marketing.whoFor.split('\n')[0]}
                    </p>
                    <details className="group mt-3">
                      <summary className="cursor-pointer list-none inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline">
                        Read the full brief
                        <ChevronRight className="w-3.5 h-3.5 transition-transform group-open:rotate-90" />
                      </summary>
                      <p className="text-text-secondary text-sm leading-relaxed whitespace-pre-line mt-3 max-h-56 overflow-y-auto pr-1">
                        {revealProgram.description}
                      </p>
                    </details>
                  </Card>
                ) : (
                  <Card glass className="p-5 w-full">
                    <p className="text-text-secondary text-sm leading-relaxed">{revealProgram.description.split('\n')[0]}</p>
                    <div className="grid grid-cols-2 gap-2.5 mt-4">
                      <div className="rounded-xl bg-white/[0.04] border border-white/8 px-3 py-2.5">
                        {/* An ongoing program has no week count to show. */}
                        <p className="text-[17px] font-black text-white tabular-nums">{revealProgram.ongoing ? 'Ongoing' : revealProgram.weeks}</p>
                        <p className="text-[10px] uppercase tracking-[0.12em] text-text-tertiary mt-1">{revealProgram.ongoing ? 'No end date' : 'Weeks'}</p>
                      </div>
                      <div className="rounded-xl bg-white/[0.04] border border-white/8 px-3 py-2.5">
                        <p className="text-[17px] font-black text-white tabular-nums">{revealProgram.daysPerWeek}</p>
                        <p className="text-[10px] uppercase tracking-[0.12em] text-text-tertiary mt-1">Days / week</p>
                      </div>
                    </div>
                  </Card>
                )}

              </div>
            )}

            {revealNutrition && (
              <Card glass className="p-5 w-full">
                <p className="text-[10px] font-bold text-accent uppercase tracking-[0.16em]">Your nutrition targets</p>
                <div className="flex items-baseline gap-2 mt-2">
                  <p className="text-[38px] font-black text-white leading-none tracking-tight tabular-nums">
                    {revealNutrition.calories.toLocaleString()}
                  </p>
                  <p className="text-sm text-text-secondary">cal / day</p>
                </div>
                <p className="text-xs text-text-tertiary mt-1.5">
                  {revealNutrition.calorieAdjustment === 0
                    ? `Maintenance (${revealNutrition.maintenanceCalories.toLocaleString()} cal)`
                    : `${revealNutrition.maintenanceCalories.toLocaleString()} cal maintenance ${revealNutrition.calorieAdjustment > 0 ? '+' : '−'} ${Math.abs(revealNutrition.calorieAdjustment)} for ${revealNutrition.goalLabel}`}
                </p>

                {/* A bar per macro rather than three number tiles: the split
                    between them is the thing worth seeing, and three equal
                    boxes hide it. */}
                <div className="mt-4 space-y-2.5">
                  {[
                    { label: 'Protein', value: revealNutrition.protein, cals: revealNutrition.protein * 4, bar: 'bg-red-400', text: 'text-red-400' },
                    { label: 'Carbs', value: revealNutrition.carbs, cals: revealNutrition.carbs * 4, bar: 'bg-blue-400', text: 'text-blue-400' },
                    { label: 'Fat', value: revealNutrition.fat, cals: revealNutrition.fat * 9, bar: 'bg-yellow-400', text: 'text-yellow-400' },
                  ].map((m) => {
                    const total = revealNutrition.protein * 4 + revealNutrition.carbs * 4 + revealNutrition.fat * 9;
                    const pct = total > 0 ? Math.round((m.cals / total) * 100) : 0;
                    return (
                      <div key={m.label}>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-xs text-text-secondary">{m.label}</span>
                          <span className={`text-sm font-black tabular-nums ${m.text}`}>
                            {m.value}g <span className="text-[10px] font-bold text-text-tertiary">{pct}%</span>
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-white/[0.07] mt-1.5 overflow-hidden">
                          <div className={`h-full rounded-full ${m.bar}`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {revealNutrition.rationale && (
                  <p className="text-xs text-text-secondary leading-relaxed mt-4">{revealNutrition.rationale}</p>
                )}
                {!revealNutrition.usedRealBiometrics && (
                  <p className="text-[10px] text-text-tertiary mt-2">
                    Estimated from your training frequency — add your height and weight in Profile for a more precise target.
                  </p>
                )}
                <HealthSources className="mt-4" />
              </Card>
            )}
          </div>

          {/* The core promise of the whole goal-weight question: a concrete,
              personalized timeline tied to the specific program just
              assigned, not a "results vary" hand-wave. Full width under both
              columns, so neither is stretched by it. */}
          {revealProgram && revealTimeline && revealTimeline.weeksToGoal > 0 && (
            <div className="mt-4 rounded-2xl border border-accent/25 bg-accent/[0.07] p-4 flex items-start gap-3">
              {revealTimeline.direction === 'lose'
                ? <TrendingDown className="w-5 h-5 text-accent flex-shrink-0 mt-0.5" />
                : <TrendingUp className="w-5 h-5 text-accent flex-shrink-0 mt-0.5" />}
              <p className="text-sm text-text-secondary leading-relaxed">
                You&apos;ll reach your goal weight in{' '}
                <span className="text-white font-bold">
                  ~{revealTimeline.monthsToGoal} month{revealTimeline.monthsToGoal !== 1 ? 's' : ''}
                </span>{' '}
                on this program, {revealTimeline.direction === 'lose' ? 'losing' : 'gaining'}{' '}
                ~{Math.abs(Math.round(weightUnit === 'lbs' ? kgToLbs(revealTimeline.weightChangeKg) : revealTimeline.weightChangeKg))}{weightUnit} at a safe, sustainable pace.
              </p>
            </div>
          )}

          {/* A checkout or store purchase that failed after the account was
              made lands here; say so, the way forward is still the button. */}
          {error && (
            <div className="mt-6 lg:max-w-sm lg:mx-auto text-sm text-red-400 text-center bg-red-400/10 border border-red-400/20 rounded-xl p-3">{error}</div>
          )}
          <div className="mt-7 lg:max-w-sm lg:mx-auto">
            <Button fullWidth size="lg" onClick={proceedToApp}>
              Let&apos;s Go <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (authLoading || needsAccount === null) return <BrandSplash />;

  // The program, before anything is asked for: what it is, its shape, why it
  // was picked. Skipped when the match could not be fetched (the offer page
  // then explains that the program is matched once the account exists) and
  // after a sign-up error, which belongs on the offer page.
  if (phase === 'reveal' && needsAccount && !briefSeen && !error && previewState !== 'failed' && !preselectedProgramId) {
    const backToQuiz = () => {
      const last = STEPS.length - 1;
      setStep(STEPS[last] === 'analysing' ? Math.max(0, last - 1) : last);
      setPhase('quiz');
    };
    return (
      <ProgramChooser
        options={previewOptions}
        selected={previewProgram}
        onSelect={setPreviewProgram}
        reasonsFor={(pr) => whyThisFits({ goal, equipment, experience, trainingDays, blocker, programName: shortProgramName(pr.name), commitment: pr.marketing?.commitment, goalMatches: pr.goalMatches })}
        notesFor={(pr) => [
          ...(sessionMinutes && pr.sessionMinutes
            ? [pr.sessionMinutes <= sessionMinutes
              ? `Sessions run about ${pr.sessionMinutes} minutes, inside the ${sessionMinutes} you have.`
              : pr.sessionMinutes <= sessionMinutes + SESSION_SLACK_MINUTES
              ? `Sessions run about ${pr.sessionMinutes} minutes, close to the ${sessionMinutes} you have.`
              : `Sessions run about ${pr.sessionMinutes} minutes. On a day you only have ${sessionMinutes}, the workout offers a shorter version.`]
            : []),
          ...(avoidAreas?.length
            ? [`You flagged your ${avoidAreas.map((a) => areaLabel(a).toLowerCase()).join(', ')}. Exercises that load ${avoidAreas.length > 1 ? 'them' : 'it'} are marked in the workout, with a swap offered.`]
            : []),
        ]}
        vv={vv}
        onBack={backToQuiz}
        onContinue={() => { setYoursSeen(false); setBriefSeen(true); }}
      />
    );
  }

  // Arrived with a program picked, and it is still loading: wait rather than
  // show the offer for a moment and then this screen.
  if (phase === 'reveal' && needsAccount && preselectedProgramId && !yoursSeen && !error && (previewState === 'idle' || previewState === 'loading')) {
    return (
      <div className="onb-shell fixed inset-0 isolate flex items-center justify-center gap-3 text-text-secondary">
        <OnbBackdrop /><Loader2 className="w-5 h-5 text-accent animate-spin" /> <span className="text-[15px]">Getting your program…</span>
      </div>
    );
  }

  if (phase === 'reveal' && needsAccount && !yoursSeen && !error && !accountReady && !isGenerating && previewProgram && canMakeYours) {
    return (
      <MakeItYours
        key={previewProgram.id}
        programName={shortProgramName(previewProgram.name)} weeks={previewProgram.weeks} ongoing={previewProgram.ongoing} daysPerWeek={previewProgram.daysPerWeek}
        days={Array.isArray(pickedWeek) ? pickedWeek : null}
        avoid={protectAreas}
        swaps={mySwaps}
        onSwaps={(m) => setSwaps((all) => ({ ...all, [previewProgram.id]: m }))}
        backdrop={<OnbBackdrop />}
        vv={vv}
        onBack={() => {
          if (briefSeen) { setBriefSeen(false); return; }
          const last = STEPS.length - 1;
          setStep(STEPS[last] === 'analysing' ? Math.max(0, last - 1) : last);
          setPhase('quiz');
        }}
        onDone={() => { setYoursSeen(true); }}
      />
    );
  }

  if (phase === 'reveal' && needsAccount) {
    return (
      <div data-onb-focus className="onb-shell relative isolate min-h-screen overflow-x-hidden">
        <OnbBackdrop fixed />
        <div className="relative mx-auto w-full max-w-lg px-4 pt-2">
          <button
            onClick={() => {
              // Back to the last screen that asks something; the "building"
              // screen would only bounce straight forward again.
              setError(null);
              if (yoursSeen && canMakeYours && !accountReady) { setYoursSeen(false); return; }
              if (briefSeen && previewProgram && !preselectedProgramId) { setBriefSeen(false); return; }
              const last = STEPS.length - 1;
              setStep(STEPS[last] === 'analysing' ? Math.max(0, last - 1) : last);
              setPhase('quiz');
            }}
            disabled={isGenerating}
            className="p-2 -ml-2 rounded-xl text-text-secondary hover:text-white hover:bg-white/5 transition-colors disabled:opacity-40"
            aria-label="Back to your answers"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        </div>
        <RevealOffer
          name={name}
          goal={goal} equipment={equipment} experience={experience} trainingDays={trainingDays}
          blocker={blocker} trainingFor={trainingFor}
          match={previewProgram} chosen={!!preselectedProgramId} matchState={previewState} options={previewOptions} onPick={setPreviewProgram}
          timeline={biometricsValid ? goalTimelineFor(ageNum, weightNum, targetWeightNum) : null}
          weightUnit={weightUnit}
          busy={isGenerating}
          error={error}
          preferredPlanId={preselectedPlanId}
          accountCreated={accountReady}
          onSkip={enterApp}
          swapCount={Object.keys(mySwaps).length}
          email={email} onEmail={setEmail}
          optIn={marketingOptIn} onOptIn={setMarketingOptIn}
          errorCode={errorCode}
          onStart={(pw: string, plan: { id: string; months: 1 | 3 | 6 | 12 } | null, offer: OfferWords, storePackage?: StorePackage | null) => {
            if (accountReady) { void retryPayment(plan, offer, storePackage); return; }
            // The email and its marketing choice are recorded as they always
            // were (api/onboarding/lead), now at the moment the account is asked for.
            const key = email.trim().toLowerCase();
            if (key && leadSentForRef.current !== key) {
              leadSentForRef.current = key;
              fetch('/api/onboarding/lead', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
                body: JSON.stringify({ email, name, optIn: marketingOptIn, campaign: sessionCampaign() }),
              }).catch(() => { leadSentForRef.current = null; });
            }
            setPassword(pw);
            pendingStoreRef.current = offer.kind === 'store' ? storePackage ?? null : null;
            pendingCheckoutRef.current = offer.kind !== 'store' && offer.checkout && plan ? { planId: plan.id, months: plan.months } : null;
            trackEvent('OnboardingStartPressed', { offer: offer.kind });
            void handleFinish(pw);
          }}
        />
      </div>
    );
  }

  const percent = intakePercent(step, TOTAL_STEPS);
  const isBreak = stepId === 'break';
  // "3/7": only the screens that ask something are counted.
  const asking: StepId[] = STEPS.filter((x) => x !== 'break' && x !== 'analysing');
  const counted = asking.includes(stepId) ? { at: asking.indexOf(stepId) + 1, of: asking.length } : null;

  return (
    <div data-onb-focus className="onb-shell fixed inset-x-0 top-0 isolate h-[100dvh] flex flex-col overflow-hidden"
      style={vv ? { height: vv.h, transform: vv.top ? `translateY(${vv.top}px)` : undefined } : undefined}>
      {/* One screen, three bands: the bar, the question, the button. The
          screen never grows past the phone, so the button is always at the
          bottom and only a long list of options scrolls, inside the middle. */}
      <OnbBackdrop />
      {/* Bar: back, how far through, which question of how many. */}
      <div className="flex-shrink-0 px-5 pt-[max(0.75rem,env(safe-area-inset-top))] max-w-lg mx-auto w-full">
        <div className="flex items-center gap-3 h-11">
          {step === 0 ? (
            <Link href={inApp ? '/welcome' : searchParams.get('next') === '1' ? '/start' : '/'} prefetch className="-ml-2 w-10 h-10 flex items-center justify-center rounded-full text-white/80 hover:text-white" aria-label="Back">
              <ChevronLeft className="w-6 h-6" />
            </Link>
          ) : (
            <button onClick={() => go(-1)} disabled={isGenerating} aria-label="Back" className="-ml-2 w-10 h-10 flex items-center justify-center rounded-full text-white/80 hover:text-white disabled:opacity-40">
              <ChevronLeft className="w-6 h-6" />
            </button>
          )}
          <div className="flex-1 h-[3px] rounded-full bg-white/10 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)} aria-label={STEP_TITLE[stepId]}>
            <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${percent}%` }} />
          </div>
          <span className="min-w-[2.75rem] text-right text-[13px] font-semibold text-text-secondary tabular-nums">{counted ? `${counted.at} / ${counted.of}` : ''}</span>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar flex flex-col px-5 pt-4 pb-2 max-w-lg mx-auto w-full">
        {/* key={step} remounts on every step change, which is what replays
            the CSS animation. See .wf-step for why this is no longer
            framer-motion. */}
        {referralCode && step === 0 && (
          <p className="text-xs font-semibold text-accent border border-accent/30 bg-accent/[0.07] rounded-xl px-3 py-2 mb-3">
            A friend invited you. Subscribe after your trial and you both get a month free.
          </p>
        )}
        <div key={step} className="wf-step flex-1 flex flex-col">
            {stepId === 'name' && <StepName name={name} onName={setName} onEnter={() => { if (name.trim().length >= 2) go(1); }} />}
            {stepId === 'body' && (
              <StepChoice
                title="How would you describe your body right now?"
                sub="One tap. No judgement, it is just the starting line."
                choices={BODY_TYPES}
                selected={bodyType}
                onSelect={(v) => selectAndAdvance(step, () => setBodyType(v))}
              />
            )}
            {stepId === 'you' && (
              <StepYou
                sex={sex} onSex={setSex} age={age} onAge={setAge}
                showSexPicker={!hadPrefilledSex} showAgeInput={!hadPrefilledAge}
                onDone={() => selectAndAdvance(step, () => {})}
              />
            )}
            {stepId === 'goal' && (
              <StepGoal selected={goal} onSelect={(v) => selectAndAdvance(step, () => setGoal(v))} />
            )}
            {stepId === 'areas' && (
              <StepAreas
                selected={problemAreas}
                onToggle={(v) => setProblemAreas((cur) => v === 'whole' ? (cur.includes('whole') ? [] : ['whole'])
                  : cur.includes(v) ? cur.filter((x) => x !== v) : [...cur.filter((x) => x !== 'whole'), v])}
              />
            )}
            {stepId === 'experience' && (
              <StepExperience selected={experience} onSelect={(v) => selectAndAdvance(step, () => setExperience(v))} />
            )}
            {stepId === 'days' && (
              <StepDays selected={trainingDays} onSelect={(v) => selectAndAdvance(step, () => setTrainingDays(v))} />
            )}
            {stepId === 'equipment' && (
              <StepEquipment selected={equipment} onSelect={(tier) => selectAndAdvance(step, () => {
                // The detailed kit list is kept in step with the simple answer:
                // the workout screens read it to choose which movements to offer.
                setEquipment(tier); setEquipmentItems(itemsFromTier(tier));
              })} />
            )}
            {stepId === 'protect' && (
              <StepProtect selected={avoidAreas} onChange={setAvoidAreas} />
            )}
            {stepId === 'minutes' && (
              <StepMinutes selected={sessionMinutes} onSelect={setSessionMinutes} />
            )}
            {stepId === 'break' && <StepShowcase />}
            {stepId === 'blocker' && (
              <StepChoice
                title="What's actually stopped you before?"
                sub="Be honest. Naming it is how you beat it this time."
                choices={BLOCKERS}
                selected={blocker}
                onSelect={(v) => selectAndAdvance(step, () => setBlocker(v))}
              />
            )}
            {stepId === 'priority' && (
              <StepChoice
                title="If one thing had to be your priority, what would it be?"
                sub="Everything gets trained. One thing gets the emphasis."
                choices={PRIORITIES}
                selected={priority}
                onSelect={(v) => selectAndAdvance(step, () => setPriority(v))}
              />
            )}
            {stepId === 'analysing' && <StepAnalysing />}
            {(stepId === 'height' || stepId === 'weight' || stepId === 'goalweight') && (
              <StepBiometrics
                part={stepId} showSexAge={skipYou}
                sex={sex} onSex={setSex}
                age={age} onAge={setAge}
                heightCm={heightCm} onHeight={setHeightCm}
                weightKg={weightKg} onWeight={setWeightKg}
                targetWeightKg={targetWeightKg} onTargetWeight={setTargetWeightKg}
                weightUnit={weightUnit} onWeightUnit={setWeightUnit}
                heightUnit={heightUnit} onHeightUnit={setHeightUnit}
                sexAgeAnswered={sexAgeAnswered} onEditSexAge={() => { setSex(null); setAge(''); }}
                goal={goal}
              />
            )}
            {stepId === 'email' && needsAccount && (
              <StepEmail name={name} onName={setName} email={email} onEmail={setEmail} matchState={previewState} optIn={marketingOptIn} onOptIn={setMarketingOptIn} />
            )}
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="px-4 max-w-lg mx-auto w-full mt-3">
          <div className="text-sm text-red-400 text-center bg-red-400/10 border border-red-400/20 rounded-xl p-3">
            <p>{error}</p>
            {/* The one error a visitor cannot fix on this page. Give them the
                two doors out right here, instead of a message that says
                "sign in" on a screen with no sign-in button. */}
            {errorCode === 'auth/email-already-in-use' && (
              <div className="flex items-center justify-center gap-4 mt-2.5">
                <Link href="/login" className="font-bold text-accent hover:underline">Sign in</Link>
                <span className="text-red-400/40">·</span>
                <Link href="/forgot-password" className="font-bold text-accent hover:underline">Reset password</Link>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CTA */}
      <div className="onb-cta flex-shrink-0 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] max-w-lg mx-auto w-full">
        {stepId === 'analysing' ? null : stepId === 'email' ? (
          <Button
            fullWidth
            size="lg"
            disabled={!canAdvance}
            onClick={() => {
              // Captured now, before the reveal and long before a password:
              // someone who stops at the price is still reachable. Never
              // blocks the flow.
              const key = email.trim().toLowerCase();
              if (leadSentForRef.current !== key) {
                leadSentForRef.current = key;
                fetch('/api/onboarding/lead', {
                  method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
                  body: JSON.stringify({ email, name, optIn: marketingOptIn, campaign: sessionCampaign() }),
                }).catch(() => { leadSentForRef.current = null; });
              }
              trackEvent('OnboardingRevealViewed');
              setError(null);
              setPhase('reveal');
            }}
          >
            See my program <ChevronRight className="w-4 h-4" />
          </Button>
        ) : step < TOTAL_STEPS - 1 ? (
          TAP_STEPS.has(stepId) && !canAdvance ? (
            <p className="text-center text-sm text-text-secondary h-[52px] flex items-center justify-center">Tap an option to continue</p>
          ) : (
            <Button
              fullWidth
              size="lg"
              disabled={!canAdvance}
              onClick={() => go(1)}
            >
              {isBreak ? 'Next' : 'Continue'} <ChevronRight className="w-4 h-4" />
            </Button>
          )
        ) : (
          <Button
            fullWidth
            size="lg"
            disabled={isGenerating || !canAdvance}
            onClick={() => handleFinish()}
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {needsAccount ? 'Creating your account…' : 'Setting up your program…'}
              </>
            ) : (
              <>
                <CheckCircle className="w-4 h-4" />
                {/* "Get My Plan" was a promise about something unseen. Once
                    the match is on the screen above, the button is claiming
                    a named thing, so it says so. */}
                Generate My Program
              </>
            )}
          </Button>
        )}
        {/* Said once, on the first screen; the offer page says it again. */}
        {step === 0 && (
          <p className="text-[10px] text-text-tertiary leading-relaxed text-center mt-3">
            Some programs are inspired by military training. Not affiliated with any armed force or government.
          </p>
        )}
      </div>
    </div>
  );
}

/** How many programs the list shows before "Show all". */
const CHOOSER_FIRST = 4;

/**
 * Choose your program. Every program is listed, the matcher's pick first and
 * already selected; the member can take it or pick another. A program that
 * does not suit their answers says why instead of being hidden: the matcher
 * is a set of rules, not a coach, and a wrong guess should cost a tap, not
 * lock someone out of the program they came for.
 */
function ProgramChooser({ options, selected, onSelect, reasonsFor, notesFor, vv, onBack, onContinue }: {
  options: MatchedProgram[];
  selected: MatchedProgram | null;
  onSelect: (p: MatchedProgram) => void;
  reasonsFor: (p: MatchedProgram) => string[];
  notesFor: (p: MatchedProgram) => string[];
  vv: { h: number; top: number } | null;
  onBack: () => void;
  onContinue: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const recommendedId = options[0]?.id;
  // The chosen program is always on screen, even when it sits below the fold of the short list.
  const selectedIdx = selected ? options.findIndex((o) => o.id === selected.id) : -1;
  const shown = showAll || options.length <= CHOOSER_FIRST + 1 ? options : options.filter((_, i) => i < CHOOSER_FIRST || i === selectedIdx);
  const stat = (p: MatchedProgram, label: string) => p.marketing?.stats.find((x) => x.label === label)?.value;
  return (
    <div data-onb-focus className="onb-shell fixed inset-x-0 top-0 isolate h-[100dvh] flex flex-col overflow-hidden"
      style={vv ? { height: vv.h, transform: vv.top ? `translateY(${vv.top}px)` : undefined } : undefined}>
      <OnbBackdrop />
      <div className="flex-shrink-0 px-5 pt-[max(0.75rem,env(safe-area-inset-top))] max-w-lg mx-auto w-full">
        <div className="flex items-center gap-3 h-11">
          <button onClick={onBack} aria-label="Back to your answers" className="-ml-2 w-10 h-10 flex items-center justify-center rounded-full text-white/80 hover:text-white">
            <ChevronLeft className="w-6 h-6" />
          </button>
          <div className="flex-1 h-[3px] rounded-full bg-accent" aria-hidden />
          <span className="min-w-[2.75rem]" aria-hidden />
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-5 pt-2 pb-3 max-w-lg mx-auto w-full" data-testid="program-brief">
        {options.length === 0 || !selected ? (
          <div className="h-full flex items-center justify-center gap-3 text-text-secondary">
            <Loader2 className="w-5 h-5 text-accent animate-spin" /> <span className="text-[15px]">Matching you to a program…</span>
          </div>
        ) : (
          <div className="wf-rise">
            <h1 className="onb-h1">Choose your <span className="text-accent">program</span></h1>
            <p className="onb-sub !mb-4">We recommend one from your answers. The choice is yours, and you can switch later.</p>
            <div className="space-y-2.5">
              {shown.map((o) => {
                const on = o.id === selected.id;
                const open = openId === o.id;
                const figures = [stat(o, 'Level'), stat(o, 'Length'), stat(o, 'Frequency'), o.sessionMinutes ? `about ${o.sessionMinutes} min` : null].filter(Boolean);
                const lines = open ? [...reasonsFor(o), ...notesFor(o)] : [];
                return (
                  <div key={o.id} data-testid="program-option" data-selected={on ? '1' : undefined} className={`onb-card ${on ? 'is-on' : ''}`}>
                    <button type="button" aria-pressed={on} onClick={() => onSelect(o)} className="w-full text-left px-4 pt-3 pb-2.5 flex items-start gap-3">
                      <div className="flex-1 min-w-0">
                        {o.id === recommendedId && <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-accent mb-1">Recommended for you</p>}
                        <p className="text-[16px] font-extrabold text-white leading-tight">{o.name}</p>
                        <p className="text-[12.5px] text-text-secondary mt-1 leading-snug">{figures.join(' · ')}</p>
                        {o.misfit && <p className="onb-warn-text text-[12px] font-semibold mt-1">{o.misfit}</p>}
                      </div>
                      {on ? (
                        <span className="mt-0.5 w-6 h-6 rounded-full bg-accent flex items-center justify-center flex-shrink-0"><Check className="w-4 h-4 text-black" strokeWidth={3} /></span>
                      ) : (
                        <span className="mt-0.5 w-6 h-6 rounded-full border-2 border-white/25 flex-shrink-0" />
                      )}
                    </button>
                    <button type="button" aria-expanded={open} onClick={() => setOpenId(open ? null : o.id)} className="w-full px-4 pb-2.5 flex items-center gap-1 text-[12.5px] font-semibold text-text-secondary">
                      {open ? 'Hide details' : 'Details'} <ChevronRight className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-90' : ''}`} />
                    </button>
                    {open && (
                      <div className="px-4 pb-4 border-t border-white/[0.06] pt-3">
                        {o.marketing?.hook && <p className="text-[13.5px] leading-snug text-text-secondary">{o.marketing.hook}</p>}
                        {lines.length > 0 && (
                          <ul className="space-y-1.5 mt-3">
                            {lines.map((r) => (
                              <li key={r} className="flex items-start gap-2.5">
                                <span className="mt-0.5 w-[18px] h-[18px] rounded-full bg-accent flex items-center justify-center flex-shrink-0"><Check className="w-3 h-3 text-black" strokeWidth={3.5} /></span>
                                <span className="text-[13px] leading-snug text-text-secondary">{r}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                        {o.marketing && o.marketing.phases.length > 1 && (
                          <div className="mt-3 rounded-xl bg-white/[0.03] divide-y divide-white/[0.06]">
                            {o.marketing.phases.map((ph, i) => (
                              <div key={`${ph.label}-${i}`} className="flex items-center gap-3 px-3 py-2">
                                <span className="w-5 h-5 rounded-full bg-white/[0.06] text-[11px] font-bold text-accent flex items-center justify-center flex-shrink-0">{i + 1}</span>
                                <span className="flex-1 min-w-0 text-[13px] font-semibold text-white truncate">{ph.label}</span>
                                <span className="text-[12px] text-text-secondary tabular-nums flex-shrink-0">{ph.weeks}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {shown.length < options.length && (
              <button type="button" onClick={() => setShowAll(true)} className="onb-card w-full mt-2.5 h-12 text-[14px] font-bold text-white">
                Show all {options.length} programs
              </button>
            )}
          </div>
        )}
      </div>

      <div className="onb-cta flex-shrink-0 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] max-w-lg mx-auto w-full">
        <Button fullWidth size="lg" disabled={!selected} onClick={onContinue}>Continue <ChevronRight className="w-4 h-4" /></Button>
      </div>
    </div>
  );
}

/**
 * The backdrop behind every onboarding screen: black, with two smoke-dark
 * folds on the right, each edged by one thin orange line. Drawn as a vector
 * so it is sharp on every phone and costs no download.
 */
function OnbBackdrop({ fixed }: { fixed?: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice" className={`${fixed ? 'fixed' : 'absolute'} inset-0 w-full h-full -z-10 pointer-events-none`}>
      <defs>
        <linearGradient id="onb-fold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--onb-fold-a)" /><stop offset="0.6" stopColor="var(--onb-fold-b)" /><stop offset="1" stopColor="var(--onb-bg)" />
        </linearGradient>
        <linearGradient id="onb-line" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="rgb(var(--accent-rgb))" stopOpacity="0" />
          <stop offset="0.45" stopColor="rgb(var(--accent-rgb))" stopOpacity="0.95" />
          <stop offset="1" stopColor="rgb(var(--accent-rgb))" stopOpacity="0.15" />
        </linearGradient>
        <radialGradient id="onb-warm" cx="0.95" cy="0.7" r="0.6">
          <stop offset="0" stopColor="rgb(var(--accent-rgb))" stopOpacity="0.16" /><stop offset="1" stopColor="rgb(var(--accent-rgb))" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="390" height="844" fill="var(--onb-bg)" />
      <rect width="390" height="844" fill="url(#onb-warm)" />
      {/* Upper fold */}
      <path d="M390 60 C 300 130, 250 250, 330 360 C 360 400, 380 420, 390 430 Z" fill="url(#onb-fold)" opacity="0.9" />
      <path d="M390 60 C 300 130, 250 250, 330 360 C 360 400, 380 420, 390 430" fill="none" stroke="url(#onb-line)" strokeWidth="1" opacity="0.5" />
      {/* Lower fold, sweeping up from the bottom left */}
      <path d="M-10 800 C 90 700, 250 690, 330 560 C 360 510, 380 470, 400 440 L 400 860 L -10 860 Z" fill="url(#onb-fold)" opacity="0.95" />
      {/* The glow is two wide, faint strokes, not a blur filter: a blur over a
          full-screen drawing is repainted by the phone on every frame it moves. */}
      <path d="M-10 800 C 90 700, 250 690, 330 560 C 360 510, 380 470, 400 440" fill="none" stroke="rgb(var(--accent-rgb))" strokeWidth="16" opacity="0.05" />
      <path d="M-10 800 C 90 700, 250 690, 330 560 C 360 510, 380 470, 400 440" fill="none" stroke="rgb(var(--accent-rgb))" strokeWidth="6" opacity="0.12" />
      <path d="M-10 800 C 90 700, 250 690, 330 560 C 360 510, 380 470, 400 440" fill="none" stroke="url(#onb-line)" strokeWidth="1.4" />
      <path d="M120 860 C 220 800, 320 760, 400 640" fill="none" stroke="url(#onb-line)" strokeWidth="1" opacity="0.45" />
    </svg>
  );
}

// ─── Step components ───────────────────────────────────────────────────────────

/** One question, one tap. Used by every added single-choice screen. */
function StepChoice<T extends string>({ title, sub, choices, selected, onSelect }: {
  title: string; sub: string;
  choices: { value: T; label: string; sub: string }[];
  selected: T | null; onSelect: (v: T) => void;
}) {
  return (
    <div>
      <h1 className="onb-h1">{title}</h1>
      <p className="onb-sub">{sub}</p>
      <div className="space-y-3">
        {choices.map((c) => (
          <OptionTile key={c.value} label={c.label} sub={c.sub} selected={selected === c.value} onClick={() => onSelect(c.value)} />
        ))}
      </div>
    </div>
  );
}

/**
 * The break between questions: a published standard, not a testimonial.
 * Real numbers from the same table the standards test scores against.
 */
const STEP_TITLE: Record<StepId, string> = {
  name: 'First name', goal: 'Fitness goal', experience: 'Experience', you: 'About you', height: 'Height', weight: 'Weight', goalweight: 'Goal weight',
  days: 'Training days', equipment: 'Equipment', protect: 'Areas to protect', minutes: 'Session length', break: 'Your progress', analysing: 'Building your plan',
  email: 'Your details', body: 'Your body', areas: 'Focus areas', blocker: 'What stops you', priority: 'Priority',
};

/** The first screen: what to call them. The name heads the offer ("Sam, you're a … athlete"). */
function StepName({ name, onName, onEnter }: { name: string; onName: (v: string) => void; onEnter: () => void }) {
  return (
    <div>
      <h1 className="onb-h1">What&apos;s Your <span className="text-accent">Name?</span></h1>
      <p className="onb-sub">Let&apos;s personalise your experience.</p>
      <div className="relative">
        <User aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-white/70" />
        <input
          type="text" value={name} onChange={(e) => onName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') onEnter(); }}
          placeholder="First name" autoComplete="given-name" autoCapitalize="words" enterKeyHint="next" aria-label="First name"
          className="onb-input w-full h-[58px] pl-12 pr-12 text-white text-[17px] placeholder:text-text-tertiary focus:outline-none"
        />
        {name !== '' && (
          <button type="button" onClick={() => onName('')} aria-label="Clear name" className="absolute right-3 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white/15 text-white flex items-center justify-center">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}

/** One look at what logging gives back, between the questions and the plan. Every line is a feature the app has. */
function StepShowcase() {
  const points = ['Every set logged against the last time you did it.', 'Personal records and a strength score that moves as you do.', 'Streaks, and a weekly report on what went well and what is next.'];
  return (
    <div className="my-auto">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/showcase/02.webp" alt="" className="mx-auto w-auto max-h-[36dvh] rounded-2xl border border-white/10" loading="eager" />
      <h1 className="text-2xl font-black text-white mt-5 text-center text-balance">See yourself get stronger</h1>
      <ul className="mt-4 space-y-3">
        {points.map((t) => (
          <li key={t} className="flex items-start gap-3 text-sm text-text-secondary leading-relaxed">
            <span className="w-5 h-5 rounded-md bg-accent text-black flex items-center justify-center flex-shrink-0 mt-0.5"><Check className="w-3.5 h-3.5" strokeWidth={3} /></span>
            <span>{t}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function StepIntelBreak(a: {
  trainingFor: TrainingFor | null; goal: FitnessGoal | null; experience: ExperienceLevel | null;
  trainingDays: number | null; equipment: EquipmentType | null;
}) {
  const b = intelBreakFor(a);
  return (
    <div>
      <p className="wf-readout text-[10px] font-bold text-accent">{b.eyebrow}</p>
      <h1 className="text-2xl font-black text-white mt-2 text-balance">{b.title}</h1>
      <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-surface mt-5 p-4">
        <div aria-hidden className="wf-ember pointer-events-none absolute inset-0" />
        <div className="relative divide-y divide-white/8">
          {b.rows.map((r) => (
            <div key={r.label} className="py-3">
              <p className="wf-readout text-[10px] font-bold text-text-tertiary">{r.label}</p>
              <p className="text-base font-black text-white mt-0.5">{r.value}</p>
              <p className="text-xs text-text-secondary leading-relaxed mt-1">{r.why}</p>
            </div>
          ))}
        </div>
      </div>
      <p className="text-sm text-text-secondary leading-relaxed mt-4">{b.note}</p>
    </div>
  );
}

/** A few seconds of honest status while the match request runs: three stages, filled one after another. */
function StepAnalysing() {
  const stages = ['Reading your answers', 'Matching your goal, level and equipment', 'Setting your nutrition targets'];
  // 0–300: each stage owns a hundred. Driven by time; the screen moves on by itself.
  const [p, setP] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const t = setInterval(() => setP(Math.min(300, ((Date.now() - started) / 3300) * 300)), 60);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="my-auto pb-10">
      <h1 className="onb-h1" aria-live="polite">Almost there. We&apos;re matching your program.</h1>
      <div className="mt-7 space-y-5">
        {stages.map((label, i) => {
          const pct = Math.round(Math.max(0, Math.min(100, p - i * 100)));
          return (
            <div key={label}>
              <div className="flex items-baseline justify-between gap-3">
                <span className={`text-sm font-bold ${pct > 0 ? 'text-white' : 'text-text-tertiary'}`}>{label}…</span>
                <span className="text-sm font-bold text-text-secondary tabular-nums">{pct}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/10 mt-2 overflow-hidden">
                <div className="h-full rounded-full bg-gradient-accent" style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-sm text-text-secondary mt-7">Real programs, matched to what you told us. Nothing generated on the spot.</p>
    </div>
  );
}

/** Name and email. The password is asked on the reveal, beside the button. */
function StepEmail({ name, onName, email, onEmail, matchState, optIn, onOptIn }: {
  name: string; onName: (v: string) => void; email: string; onEmail: (v: string) => void;
  matchState: 'idle' | 'loading' | 'ready' | 'failed';
  optIn: boolean; onOptIn: (v: boolean) => void;
}) {
  return (
    <div>
      <p className="wf-readout text-[10px] font-bold text-accent flex items-center gap-1.5">
        {matchState === 'ready' ? <><CheckCircle className="w-3 h-3" /> Program matched</>
          : matchState === 'loading' ? <><Loader2 className="w-3 h-3 animate-spin" /> Matching</>
          : <><CheckCircle className="w-3 h-3" /> Almost there</>}
      </p>
      <h1 className="text-2xl font-black text-white mt-2">Your program is ready.</h1>
      <p className="text-text-secondary text-sm mb-5 mt-1">Your name and email to keep it.</p>
      <div className="space-y-3">
        <input
          type="text" value={name} onChange={(e) => onName(e.target.value)} placeholder="Full name" autoComplete="name"
          className="w-full bg-surface border border-white/10 rounded-xl px-4 py-3.5 text-white text-base placeholder:text-text-tertiary focus:outline-none focus:border-accent/50"
        />
        <input
          type="email" value={email} onChange={(e) => onEmail(e.target.value)} placeholder="Email" autoComplete="email" inputMode="email"
          className="w-full bg-surface border border-white/10 rounded-xl px-4 py-3.5 text-white text-base placeholder:text-text-tertiary focus:outline-none focus:border-accent/50"
        />
      </div>
      <label className="flex items-start gap-3 mt-4 cursor-pointer">
        <input id="onboarding-marketing-opt-in" type="checkbox" checked={optIn} onChange={(e) => onOptIn(e.target.checked)} className="mt-0.5 w-4 h-4 accent-[var(--accent)] flex-shrink-0" />
        <span className="text-xs text-text-secondary leading-relaxed">Email me about my program and training tips. A few emails, one-click unsubscribe on every one.</span>
      </label>
      <p className="text-xs text-text-tertiary mt-3 text-center leading-relaxed">No spam. Unsubscribe from anything in one click.</p>
    </div>
  );
}

// Shared selection-tile language across Goal/Experience/Equipment — icon
// badge, bold label, a real checkmark badge instead of a bare icon on
// select, and a stronger glow on the active state. `layout="grid"` stacks
// icon-above-label for short single-line options (Goal); `layout="row"`
// keeps icon-beside-text for options that carry a longer description
// (Experience, Equipment) where stacking would force awkward line wraps.
function OptionTile({
  selected, onClick, icon: Icon, label, sub, layout = 'row', art,
}: {
  /** Picture on the right of the tile, fading in from the left (as on Home). */
  art?: string;
  selected: boolean;
  onClick: () => void;
  icon?: React.ElementType;
  label: string;
  sub?: string;
  layout?: 'row' | 'grid';
}) {
  // Same cards as the rest of the app: the dark card with the amber edge,
  // and the glowing "active" card when picked.
  const base = `w-full text-left rounded-[20px] transition-all active:scale-[.99] ${selected ? 'wf-set-active' : 'wf-card'} ${art ? 'wf-art' : ''}`;
  const artStyle = art ? ({ '--art': `url('${art}')` } as React.CSSProperties) : undefined;

  if (layout === 'grid') {
    return (
      <button onClick={onClick} style={artStyle} className={`${base} p-4 flex flex-col gap-3 min-h-[104px]`}>
        {Icon && (
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${selected ? 'bg-accent text-black' : 'bg-surface-elevated text-text-secondary'}`}>
            <Icon className="w-[18px] h-[18px]" />
          </div>
        )}
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className="font-bold text-white text-sm leading-tight">{label}</p>
            {sub && <p className="text-[11px] text-text-secondary mt-0.5 leading-snug">{sub}</p>}
          </div>
          {selected && (
            <div className="w-5 h-5 rounded-full bg-accent flex items-center justify-center flex-shrink-0">
              <CheckCircle className="w-3.5 h-3.5 text-black" strokeWidth={3} />
            </div>
          )}
        </div>
      </button>
    );
  }

  // The quiz card: compact, charcoal, one orange edge when picked. No picture
  // behind it; five of these have to fit a phone without scrolling.
  return (
    <button onClick={onClick} aria-pressed={selected} className={`onb-card ${selected ? 'is-on' : ''} w-full text-left px-4 min-h-[66px] py-2.5 flex items-center gap-3.5 active:scale-[.99] transition-transform`}>
      {Icon && (
        <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${selected ? 'bg-accent text-black' : 'bg-white/[0.06] text-white'}`}>
          <Icon className="w-5 h-5" />
        </div>
      )}
      <div className="flex-1 min-w-0">
        <p className="font-bold text-white text-[15px] leading-tight">{label}</p>
        {sub && <p className="text-[12.5px] mt-0.5 text-text-secondary leading-snug">{sub}</p>}
      </div>
      {selected ? (
        <div className="w-6 h-6 rounded-full bg-accent flex items-center justify-center flex-shrink-0">
          <Check className="w-4 h-4 text-black" strokeWidth={3} />
        </div>
      ) : (
        <div className="w-6 h-6 rounded-full border-2 border-white/25 flex-shrink-0" />
      )}
    </button>
  );
}

function StepYou({ sex, onSex, age, onAge, showSexPicker, showAgeInput, onDone }: {
  sex: BiologicalSex | null; onSex: (v: BiologicalSex) => void;
  age: string; onAge: (v: string) => void;
  showSexPicker: boolean; showAgeInput: boolean;
  /** Both answers are in by tap: move on, so nobody scrolls for Continue. */
  onDone: () => void;
}) {
  const ageNow = parseInt(age, 10);
  // The ruler starts on 30 when nothing has been given yet; that is then the
  // answer unless they slide it, exactly as the figure on screen says.
  useEffect(() => {
    if (showAgeInput && age === '') onAge('30');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Whichever of sex/age was not already answered on the landing page or
  // /register is asked here, on its own screen, second. Both feed the
  // matcher (sex excludes the wrong programs, age the wrong brackets) and
  // the calorie targets, so they are asked before anything else that does.
  return (
    <div className="flex-1 flex flex-col">
      <h1 className="onb-h1">{showSexPicker ? 'Who is training?' : 'How old are you?'}</h1>
      <p className="onb-sub">
        {showSexPicker ? 'Programs and calorie targets differ. Two seconds.' : 'Age sets the recovery and the standard you are measured against.'}
      </p>
      {showSexPicker && (
        <div className="grid grid-cols-2 gap-3">
          {SEX_OPTIONS.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              onClick={() => onSex(value)}
              aria-pressed={sex === value}
              className={`onb-card ${sex === value ? 'is-on' : ''} h-[58px] px-4 flex items-center justify-center gap-2`}
            >
              <Icon className={`w-5 h-5 ${sex === value ? 'text-accent' : 'text-text-secondary'}`} />
              <p className="text-base font-bold text-white">{label}</p>
            </button>
          ))}
        </div>
      )}
      {showAgeInput && (
        <div className="my-auto py-4">
          <p className="text-[13px] font-semibold text-text-secondary mb-1 text-center">Your age</p>
          <RulerPicker label="Age" testId="ruler-age" value={Number.isFinite(ageNow) ? ageNow : null} min={MIN_AGE} max={90} onChange={(v) => onAge(String(v))} />
        </div>
      )}
    </div>
  );
}

function StepGoal({ selected, onSelect }: { selected: FitnessGoal | null; onSelect: (v: FitnessGoal) => void }) {
  return (
    <div>
      <h1 className="onb-h1">What&apos;s your goal?</h1>
      <p className="onb-sub">This determines your program structure and intensity.</p>
      {/* Five even rows, each a picture card like the ones on Home. */}
      <div className="space-y-2.5">
        {GOALS.map(({ value, label, sub, icon: Icon, art }) => (
          <div key={value}>
            <OptionTile
              art={art}
              icon={Icon}
              label={label}
              sub={sub}
              selected={selected === value}
              onClick={() => onSelect(value)}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function StepExperience({ selected, onSelect }: { selected: ExperienceLevel | null; onSelect: (v: ExperienceLevel) => void }) {
  return (
    <div>
      <h1 className="onb-h1">Training experience</h1>
      <p className="onb-sub">Be honest — this shapes your rep schemes and exercise complexity.</p>
      <div className="space-y-3">
        {EXPERIENCE.map(({ value, label, sub }) => (
          <OptionTile
            key={value}
            label={label}
            sub={sub}
            selected={selected === value}
            onClick={() => onSelect(value)}
          />
        ))}
      </div>
    </div>
  );
}

function StepDays({ selected, onSelect }: { selected: number | null; onSelect: (v: number) => void }) {
  return (
    <div>
      <h1 className="onb-h1">How often do you want to train?</h1>
      <p className="onb-sub">A number you can keep to beats one you cannot.</p>
      <div className="space-y-2.5">
        {DAYS.map((d) => (
          <div key={d} className="relative">
            <OptionTile label={`${d} days per week`} sub={`${7 - d} rest day${7 - d === 1 ? '' : 's'}`} selected={selected === d} onClick={() => onSelect(d)} />
            {d === 4 && selected !== d && <span className="pointer-events-none absolute right-14 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-text-secondary">Recommended</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

function StepAreas({ selected, onToggle }: { selected: ProblemArea[]; onToggle: (v: ProblemArea) => void }) {
  return (
    <div>
      <h1 className="onb-h1">Which areas do you want to work on most?</h1>
      <p className="onb-sub">Choose all that apply.</p>
      <div className="grid grid-cols-2 gap-2.5">
        {PROBLEM_AREAS.map((a) => {
          const on = selected.includes(a.value);
          return (
            <button key={a.value} type="button" aria-pressed={on} onClick={() => onToggle(a.value)}
              className={`rounded-2xl border px-4 py-4 text-left font-bold transition-colors ${a.value === 'whole' ? 'col-span-2' : ''} ${on ? 'border-accent bg-accent/10 text-white' : 'border-white/10 bg-surface text-text-secondary hover:border-white/20'}`}>
              <span className="flex items-center justify-between">{a.label}{on && <CheckCircle className="w-4 h-4 text-accent" />}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const TRAIN_PLACES: { value: EquipmentType; label: string; sub: string; icon: React.ElementType }[] = [
  { value: 'full-gym', label: 'Full gym', sub: 'A full fitness club: barbells, racks, cables and machines.', icon: Dumbbell },
  { value: 'home', label: 'Home gym', sub: 'Dumbbells or kettlebells at home, maybe a bench.', icon: Home },
  { value: 'minimal', label: 'No equipment', sub: 'Bodyweight only, anywhere.', icon: Ban },
];

/** Where they train. Three answers, one tap; it decides which programs they can be given. */
function StepEquipment({ selected, onSelect }: { selected: EquipmentType | null; onSelect: (v: EquipmentType) => void }) {
  return (
    <div>
      <h1 className="onb-h1">Where do you exercise?</h1>
      <p className="onb-sub">Select the equipment you have access to. You can also change this later.</p>
      <div className="space-y-2.5">
        {TRAIN_PLACES.map((o) => (
          <OptionTile key={o.value} icon={o.icon} selected={selected === o.value} onClick={() => onSelect(o.value)} label={o.label} sub={o.sub} />
        ))}
      </div>
    </div>
  );
}

/** Body areas to protect. Any number, or none; it is an answer either way. */
function StepProtect({ selected, onChange }: { selected: AreaId[] | null; onChange: (v: AreaId[]) => void }) {
  const on = selected ?? [];
  const toggle = (id: AreaId) => onChange(on.includes(id) ? on.filter((x) => x !== id) : [...on, id]);
  return (
    <div>
      <h1 className="onb-h1">Anything we should <span className="text-accent">protect?</span></h1>
      <p className="onb-sub">An old injury or a sore joint. Exercises that load it get marked, with a swap offered.</p>
      <div className="grid grid-cols-2 gap-2.5">
        {AREAS.map((a) => {
          const picked = on.includes(a.id);
          return (
            <button key={a.id} type="button" aria-pressed={picked} onClick={() => toggle(a.id)}
              className={`onb-card ${picked ? 'is-on' : ''} min-h-[52px] px-3.5 flex items-center justify-between gap-2 text-left active:scale-[.99] transition-transform`}>
              <span className="text-[14.5px] font-bold text-white leading-tight">{a.label}</span>
              {picked
                ? <span className="w-5 h-5 rounded-full bg-accent flex items-center justify-center flex-shrink-0"><Check className="w-3.5 h-3.5 text-black" strokeWidth={3} /></span>
                : <span className="w-5 h-5 rounded-full border-2 border-white/25 flex-shrink-0" />}
            </button>
          );
        })}
      </div>
      <button type="button" aria-pressed={selected !== null && on.length === 0} onClick={() => onChange([])}
        className={`onb-card ${selected !== null && on.length === 0 ? 'is-on' : ''} w-full mt-2.5 min-h-[52px] px-3.5 flex items-center justify-between gap-2 text-left active:scale-[.99] transition-transform`}>
        <span className="text-[14.5px] font-bold text-white">Nothing to protect</span>
        {selected !== null && on.length === 0
          ? <span className="w-5 h-5 rounded-full bg-accent flex items-center justify-center flex-shrink-0"><Check className="w-3.5 h-3.5 text-black" strokeWidth={3} /></span>
          : <span className="w-5 h-5 rounded-full border-2 border-white/25 flex-shrink-0" />}
      </button>
      <p className="text-[11.5px] leading-snug text-text-tertiary mt-3">This is not medical advice. If something hurts, see a doctor or physiotherapist before you train it.</p>
    </div>
  );
}

const MINUTES_SUB: Record<SessionMinutes, string> = { 30: 'Short and focused', 45: 'A solid session', 60: 'The full session', 90: 'Time for everything' };

/** How long they can train. Prefers programs that fit, and lets the workout offer a shorter day. */
function StepMinutes({ selected, onSelect }: { selected: SessionMinutes | null; onSelect: (v: SessionMinutes) => void }) {
  return (
    <div>
      <h1 className="onb-h1">How long can you train?</h1>
      <p className="onb-sub">Per session, warm-up included.</p>
      <div className="space-y-2.5">
        {SESSION_MINUTES.map((m) => (
          <OptionTile key={m} icon={Timer} selected={selected === m} onClick={() => onSelect(m)} label={`${m} minutes`} sub={MINUTES_SUB[m]} />
        ))}
      </div>
    </div>
  );
}

/** Two-way unit switch above a ruler. */
function UnitSwitch<T extends string>({ value, options, onChange, label }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="flex gap-2" role="group" aria-label={label}>
      {options.map(([u, text]) => (
        <button key={u} type="button" aria-pressed={value === u} onClick={() => { if (u !== value) onChange(u); }}
          className={`min-w-[72px] h-10 px-5 rounded-full text-sm font-bold transition-colors ${value === u ? 'bg-accent text-black' : 'bg-white/[0.06] border border-white/10 text-text-secondary'}`}>{text}</button>
      ))}
    </div>
  );
}

const SEX_OPTIONS: { value: BiologicalSex; label: string; icon: React.ElementType }[] = [
  { value: 'male', label: 'Male', icon: User },
  { value: 'female', label: 'Female', icon: User },
];

// The drawn BMI scale. 15–40 covers the range real readings land in, and
// the healthy band matches calculateBmi's own thresholds exactly — a bar
// that disagreed with the number printed above it would be worse than no
// bar at all.
const SCALE_MIN = 15;
const SCALE_MAX = 40;
const HEALTHY_LOW = 18.5;
const HEALTHY_HIGH = 25;

function StepBiometrics({
  sex, onSex, age, onAge, heightCm, onHeight, weightKg, onWeight, targetWeightKg, onTargetWeight,
  weightUnit, onWeightUnit, heightUnit, onHeightUnit, sexAgeAnswered, onEditSexAge, goal, part, showSexAge,
}: {
  /** Sex and age came from the landing page, not the screen before: show them with a way to correct. */
  showSexAge: boolean;
  /** One ruler per screen: which of the three this screen asks. */
  part: 'height' | 'weight' | 'goalweight';
  goal: FitnessGoal | null;
  sex: BiologicalSex | null; onSex: (v: BiologicalSex) => void;
  age: string; onAge: (v: string) => void;
  heightCm: string; onHeight: (v: string) => void;
  weightKg: string; onWeight: (v: string) => void;
  targetWeightKg: string; onTargetWeight: (v: string) => void;
  weightUnit: 'kg' | 'lbs'; onWeightUnit: (v: 'kg' | 'lbs') => void;
  heightUnit: 'cm' | 'ftin'; onHeightUnit: (v: 'cm' | 'ftin') => void;
  sexAgeAnswered: boolean; onEditSexAge: () => void;
}) {
  // heightCm / weightKg / targetWeightKg are the parent's canonical values
  // (always cm and kg, used for BMI, nutrition targets and program matching).
  // The rulers show them in whichever unit is chosen and write back metric.
  const num = (v: string): number | null => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
  const hCm = num(heightCm), wKg = num(weightKg), tKg = num(targetWeightKg);
  // A ruler always sits on some figure, so each starts on a sensible one as
  // its screen opens, and that figure is the answer unless it is moved. The
  // goal starts a little below or above the weight just given, in the
  // direction the chosen goal points.
  useEffect(() => {
    if (part === 'height' && heightCm === '') onHeight(sex === 'female' ? '165' : '178');
    if (part === 'weight' && weightKg === '') onWeight(sex === 'female' ? '68' : '82');
    if (part === 'goalweight' && targetWeightKg === '') {
      const w = parseFloat(weightKg) || (sex === 'female' ? 68 : 82);
      const t = goal === 'lose-fat' ? w - 5 : goal === 'build-muscle' || goal === 'strength' ? w + 3 : w;
      onTargetWeight(String(Math.max(35, Math.round(t * 2) / 2)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [part]);

  // The reference line at the bottom of this step. Computed here rather than
  // passed in, because it is derived entirely from two fields this component
  // already owns. Null until both are in a plausible range — a half-typed
  // height would otherwise flash a nonsense BMI on every keystroke.
  const bmiHeight = parseFloat(heightCm);
  const bmiWeight = parseFloat(weightKg);
  const bmiTarget = parseFloat(targetWeightKg);
  const weightsPlausible = bmiWeight >= 30 && bmiWeight <= 300 && bmiTarget >= 30 && bmiTarget <= 300;
  const goalWeightNudge: string | null = !weightsPlausible || !goal ? null
    : goal === 'lose-fat' && bmiTarget >= bmiWeight
      ? 'You picked Lose Fat, but this goal weight is not below your current weight. Your calories will be set to a deficit either way. If you want to hold your weight and change shape, go back and pick Recomposition.'
    : (goal === 'build-muscle' || goal === 'strength') && bmiTarget < bmiWeight
      ? `You picked ${goal === 'strength' ? 'Strength' : 'Build Muscle'}, but this goal weight is below your current weight. Your calories will be set to a surplus for muscle. If losing weight matters more, go back and pick Lose Fat.`
    : null;
  const bmiReading = (bmiHeight >= 100 && bmiHeight <= 250 && bmiWeight >= 30 && bmiWeight <= 300)
    ? (() => {
        const { bmi, healthyWeightRangeKg } = calculateBmi(bmiHeight, bmiWeight);
        const show = (kg: number) => (weightUnit === 'lbs' ? kgToLbs(kg) : kg);
        // Where a BMI sits on the drawn scale, as a percentage. The scale
        // runs 15–40 because that is the range real readings fall in;
        // anchoring it at zero would squash every human being into the
        // middle third of the bar.
        const pos = (v: number) => Math.min(100, Math.max(0, ((v - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)) * 100));
        // The goal weight, on the same scale. This is the reason the panel
        // is worth its space: a bare number tells a heavier man something he
        // already knows, whereas two marks and the distance between them
        // show him where he is going. Only drawn once the goal is plausible.
        const goalBmi = (bmiTarget >= 30 && bmiTarget <= 300)
          ? Math.round((bmiTarget / ((bmiHeight / 100) ** 2)) * 10) / 10
          : null;
        return {
          bmi,
          low: show(healthyWeightRangeKg[0]),
          high: show(healthyWeightRangeKg[1]),
          pct: pos(bmi),
          goalBmi,
          goalPct: goalBmi === null ? null : pos(goalBmi),
          bandLeft: pos(HEALTHY_LOW),
          bandWidth: pos(HEALTHY_HIGH) - pos(HEALTHY_LOW),
        };
      })()
    : null;

  return (
    <div className="flex-1 flex flex-col">
      <h1 className="onb-h1">
        {part === 'height' ? 'How tall are you?' : part === 'weight' ? 'What do you weigh?' : 'What weight are you aiming for?'}
      </h1>
      <p className="onb-sub">
        {part === 'height' ? 'Slide to set your height.'
          : part === 'weight' ? 'Slide to set your weight.'
          : 'Slide to set your goal weight.'}
      </p>

      {part === 'height' && (!sexAgeAnswered || showSexAge) && (<>
      {sexAgeAnswered ? (
        // Already answered on the landing page seconds ago — re-asking the
        // exact same question here read as the app not listening. Shown as
        // a confirmation instead, with an escape hatch in case the landing
        // page tap was a mistake.
        <div className="flex items-center justify-between mb-5 p-3 bg-surface rounded-xl border border-white/8">
          <p className="text-sm text-white">
            <span className="font-bold">{sex === 'male' ? 'Male' : 'Female'}</span>, age <span className="font-bold">{age}</span>
          </p>
          <button onClick={onEditSexAge} className="text-xs text-accent font-medium hover:underline">Not you?</button>
        </div>
      ) : (
        <>
          <p className="text-xs font-medium text-text-secondary mb-2">Sex</p>
          <div className="grid grid-cols-2 gap-2 mb-5">
            {SEX_OPTIONS.map(({ value, label, icon: Icon }) => (
              <button key={value} onClick={() => onSex(value)} className="w-full">
                <Card className={`p-3 text-center transition-colors ${sex === value ? 'border-accent bg-accent/5' : ''}`}>
                  <Icon className="w-4 h-4 mx-auto mb-1 text-text-secondary" />
                  <p className="text-xs font-medium text-white">{label}</p>
                </Card>
              </button>
            ))}
          </div>
        </>
      )}

      {!sexAgeAnswered && age !== '' && parseInt(age, 10) < MIN_AGE && <p className="text-xs text-red-400 mb-3">You need to be 13 or over to use Warfare Fitness.</p>}
      {!sexAgeAnswered && (
        <div className="mb-5">
          <label className="text-xs font-medium text-text-secondary mb-1.5 block">Age</label>
          <input
            type="number"
            inputMode="numeric"
            value={age}
            onChange={(e) => onAge(e.target.value)}
            placeholder="28"
            className="w-full bg-surface border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm placeholder:text-text-tertiary focus:outline-none focus:border-accent/50"
          />
        </div>
      )}

      </>)}

      {/* Height: slide the ruler. Stored in cm whatever is shown. */}
      {/* Height. Stored in cm whatever is shown. */}
      {part === 'height' && <div className="my-auto py-4">
        {heightUnit === 'cm' ? (
          <RulerPicker label="Height" testId="ruler-height" unit="cm" min={120} max={220} value={hCm === null ? null : Math.round(hCm)} onChange={(v) => onHeight(String(v))} />
        ) : (
          <RulerPicker label="Height" testId="ruler-height" min={48} max={87} major={12} value={hCm === null ? null : Math.round(hCm / 2.54)}
            format={(v) => `${Math.floor(v / 12)}'${v % 12}"`} tickLabel={(v) => `${v / 12}'`} onChange={(v) => onHeight(String(Math.round(v * 2.54 * 10) / 10))} />
        )}
        <div className="flex justify-center mt-6">
          <UnitSwitch value={heightUnit} options={[['cm', 'cm'], ['ftin', 'ft / in']]} onChange={onHeightUnit} label="Height unit" />
        </div>
      </div>}

      {/* Weight. Stored in kg whatever is shown. */}
      {part === 'weight' && <div className="my-auto py-4">
        {weightUnit === 'kg'
          ? <RulerPicker label="Weight" testId="ruler-weight" unit="kg" min={35} max={200} step={0.5} major={10} value={wKg === null ? null : Math.round(wKg * 2) / 2} format={(v) => v.toFixed(1)} onChange={(v) => onWeight(String(v))} />
          : <RulerPicker label="Weight" testId="ruler-weight" unit="lb" min={80} max={440} value={wKg === null ? null : Math.round(kgToLbs(wKg))} onChange={(v) => onWeight(String(lbsToKg(v)))} />}
        <div className="flex justify-center mt-6">
          <UnitSwitch value={weightUnit} options={[['kg', 'kg'], ['lbs', 'lb']]} onChange={onWeightUnit} label="Weight unit" />
        </div>
      </div>}

      {/* Goal weight — mandatory alongside current weight. Without it there's
          no timeline to estimate ("reach your goal in X months") and no way
          to match program duration to how long that goal actually takes. */}
      {part === 'goalweight' && <div className="my-auto py-4">
        {weightUnit === 'kg'
          ? <RulerPicker label="Goal weight" testId="ruler-goal" unit="kg" min={35} max={200} step={0.5} major={10} value={tKg === null ? null : Math.round(tKg * 2) / 2} format={(v) => v.toFixed(1)} onChange={(v) => onTargetWeight(String(v))} />
          : <RulerPicker label="Goal weight" testId="ruler-goal" unit="lb" min={80} max={440} value={tKg === null ? null : Math.round(kgToLbs(tKg))} onChange={(v) => onTargetWeight(String(lbsToKg(v)))} />}
        <div className="flex justify-center mt-6">
          <UnitSwitch value={weightUnit} options={[['kg', 'kg'], ['lbs', 'lb']]} onChange={onWeightUnit} label="Weight unit" />
        </div>
        {/* The goal and the goal weight can contradict each other: "Lose
            fat" with a heavier target, or "Build muscle" with a lighter one.
            Calories follow the goal and the timeline follows the weight, so
            the two would quietly disagree all the way through the app. A
            nudge, not a block: recomposition is a real reason to want both. */}
        {goalWeightNudge && (
          <div data-testid="goal-nudge" className="mt-4 flex items-start gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2.5">
            <AlertTriangle className="onb-warn-text w-4 h-4 flex-shrink-0 mt-0.5" />
            <p className="onb-warn-body text-[13px] leading-snug">{goalWeightNudge}</p>
          </div>
        )}
      </div>}

      {/* What is left of the BMI step. It used to be a screen of its own,
          opening with a large coloured category label — which for a lot of
          people meant being told they were "Obese" in red immediately before
          being asked to create an account, having been shown nothing in
          return yet. As a reference figure it is worth a line; the category
          judgement is not worth a screen, and BMI cannot tell muscle from
          fat anyway. Appears only once both numbers are actually valid. */}
      {part === 'goalweight' && bmiReading && (
        <div className="onb-tall-only relative overflow-hidden rounded-2xl border border-accent/20 bg-surface/60 px-4 py-4 mt-4">
          {/* The same faint grid the landing page uses, so a readout inside
              the product looks like it came from the same instrument. Static
              background-image on an element that already exists — no extra
              node, no animation, no filter. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-[0.5]"
            style={{
              backgroundImage:
                'radial-gradient(90% 70% at 100% 0%, rgb(var(--accent-rgb) / 0.10), transparent 62%),' +
                'linear-gradient(rgb(var(--accent-rgb) / 0.045) 1px, transparent 1px),' +
                'linear-gradient(90deg, rgb(var(--accent-rgb) / 0.045) 1px, transparent 1px)',
              backgroundSize: '100% 100%, 26px 26px, 26px 26px',
            }}
          />
          <div className="relative">
            <div className="flex items-baseline justify-between">
              <p className="wf-readout text-[10px] font-bold text-accent">Body mass index</p>
              <p className="text-[10px] text-text-tertiary tabular-nums">
                healthy {bmiReading.low}–{bmiReading.high} {weightUnit}
              </p>
            </div>

            <p className="text-3xl font-black text-white tabular-nums leading-none mt-2">
              {bmiReading.bmi}
            </p>

            {/* The scale. The healthy band is drawn as a lit section rather
                than stated as a verdict — no "Obese" label, which is what
                made the old full-screen version worth deleting. */}
            <div className="relative h-8 mt-3">
              {/* The unlit part of the track has to be clearly visible or
                  the healthy band reads as a bar that simply ends, not as a
                  section of a scale — which loses the only thing the scale
                  is for: seeing where you sit ALONG it. */}
              <div className="absolute inset-x-0 top-3 h-1.5 rounded-full bg-white/[0.14] overflow-hidden">
                <div
                  className="absolute inset-y-0 bg-success/55"
                  style={{ left: `${bmiReading.bandLeft}%`, width: `${bmiReading.bandWidth}%` }}
                />
              </div>

              {/* Goal weight, hollow — where they are heading. Drawn first so
                  the solid current marker wins if the two overlap. */}
              {bmiReading.goalPct !== null && (
                <span
                  aria-hidden
                  className="absolute top-[7px] w-3 h-3 -ml-1.5 rounded-full border-2 border-white/55 bg-background"
                  style={{ left: `${bmiReading.goalPct}%` }}
                />
              )}
              {/* Where they are now. */}
              <span
                aria-hidden
                className="absolute top-[5px] w-4 h-4 -ml-2 rounded-full bg-accent ring-4 ring-accent/20"
                style={{ left: `${bmiReading.pct}%` }}
              />

              <div className="absolute inset-x-0 bottom-0 flex justify-between text-[9px] text-text-tertiary tabular-nums">
                <span>{SCALE_MIN}</span>
                <span>{SCALE_MAX}</span>
              </div>
            </div>

            <p className="text-[11px] text-text-tertiary leading-relaxed mt-2">
              {bmiReading.goalBmi !== null
                ? <>Your goal weight puts you at <span className="text-white font-semibold tabular-nums">{bmiReading.goalBmi}</span>. A reference point only — it can&apos;t tell muscle from fat.</>
                : <>A reference point only — it can&apos;t tell muscle from fat.</>}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
