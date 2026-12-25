export const HABIT_KEYS = [
  'water', 'sleep', 'meditation', 'stretching', 'creatine', 'vitaminD', 'reading',
] as const;
export type HabitKey = typeof HABIT_KEYS[number];

export interface HabitLog {
  id: string;          // `${userId}_${date}`
  userId: string;
  date: string;         // YYYY-MM-DD, local
  habits: Partial<Record<HabitKey, boolean>>;
  updatedAt: unknown;
}

export interface UserGoals {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  water: number;
}

export type EventType =
  | 'WORKOUT_COMPLETED'
  | 'MEAL_LOGGED'
  | 'WATER_LOGGED'
  | 'WEIGHT_RECORDED'
  | 'MEASUREMENTS_RECORDED'
  | 'CHECKIN_SUBMITTED';

export interface AppEvent {
  id: string;
  type: EventType;
  userId: string;
  trainerId: string;
  payload: Record<string, unknown>;
  createdAt: unknown;
}

export interface StatsCache {
  totalWorkouts: number;
  caloriesToday: number;
  waterToday: number;   // ml
  streak: number;
  lastUpdated: unknown;
  cacheDate?: string;          // YYYY-MM-DD local date when cache was last written
  lastWorkoutDate?: string;    // YYYY-MM-DD of the most recent completed workout
  fullDate?: string;           // YYYY-MM-DD local date the WHOLE cache was last derived from the events
}

export interface TenantStripe {
  customerId?: string;
  subscriptionId?: string;
  subscriptionStatus: 'active' | 'trialing' | 'past_due' | 'canceled' | 'inactive';
  currentPeriodEnd?: unknown;
}

export interface Tenant {
  id: string;
  trainerId: string;
  name: string;
  email: string;
  createdAt: unknown;
  stripe: TenantStripe;
}

export interface ActiveProgram {
  programId: string;
  programName: string;
  enrolledAt: unknown;
  startDate?: string;              // ISO 'YYYY-MM-DD' (legacy)
  programStartDate?: string;       // Full ISO timestamp (new)
  completedWorkouts: number;
  totalWorkouts: number;           // training days in the whole program; 0 for an ongoing program (no end)
  lastCompletedDayIndex?: number;  // absolute day index (0-based) of the last non-repeated day completed
  /** The member finished this program and chose to keep going: it no longer
   *  ends, the final phase repeats and the weights keep progressing. */
  keepGoing?: boolean;
}

// Saved position for a program the user isn't currently active on — same
// fields as ActiveProgram minus programId (that's the map key) since it's
// otherwise the exact same shape mirrored to/from `activeProgram` on switch.
export interface ProgramProgressSnapshot {
  programName: string;
  enrolledAt: unknown;
  programStartDate?: string;
  completedWorkouts: number;
  totalWorkouts: number;
  lastCompletedDayIndex?: number;
  keepGoing?: boolean;
}

/**
 * 'military-prep' maps to the `endurance` program goal. Without it the four
 * selection programs — the brand's namesake — could not be reached from the
 * quiz at all: none of the other goals maps to endurance, so in a simulation
 * of every onboarding answer they were assigned zero times.
 */
export type FitnessGoal = 'military-prep' | 'lose-fat' | 'build-muscle' | 'recomposition' | 'strength';
export type ExperienceLevel = 'beginner' | 'intermediate' | 'advanced';
export type EquipmentType = 'home' | 'full-gym' | 'minimal';
export type BiologicalSex = 'male' | 'female';
/** Program matching buckets for a member's age. See lib/ageBracket. */
export type AgeBracket = '18-29' | '30-39' | '40-49' | '50-plus';

export interface OnboardingData {
  fitnessGoal: FitnessGoal;
  experience: ExperienceLevel;
  trainingDays: number;
  equipment: EquipmentType;
  /** The individual items ticked in the quiz's equipment picker. The tier
   *  above is derived from it for the matcher. Empty/missing = unknown
   *  (members who answered before the picker existed). See lib/equipment. */
  equipmentItems?: string[];
  limitations?: string;
  /** Body areas flagged in onboarding (ids from lib/aiProgram AREAS). The workout marks exercises that load one and offers a swap. */
  avoidAreas?: string[];
  sex?: BiologicalSex;
  age?: number;
  heightCm?: number;
  medicalHistory?: MedicalHistoryAnswers;
  targetFocus?: 'full-body' | 'upper-body' | 'lower-body' | 'core';
  sessionMinutes?: 30 | 45 | 60 | 90;
  trainingStyle?: 'free-weights' | 'machines' | 'bodyweight' | 'mixed';
  targetWeightKg?: number;
  /**
   * Intake answers that surround the matcher without feeding it: who the
   * person is training as, what they do, what stopped them before, what
   * they would prioritise. Used for the reveal copy and email segmenting.
   * See lib/onboardingIntake.ts. The matcher's inputs are the fields above.
   */
  trainingFor?: 'selection' | 'active-duty' | 'first-responder' | 'hybrid' | 'comeback';
  occupation?: 'military-combat' | 'military-support' | 'police' | 'fire-ems' | 'preparing' | 'civilian' | 'prefer-not';
  blocker?: 'hopping' | 'falling-off' | 'no-time' | 'injuries' | 'alone';
  priority?: 'strength' | 'running' | 'size' | 'fat-loss' | 'mobility' | 'rucking' | 'swimming';
  bodyType?: 'slim' | 'average' | 'soft' | 'heavy' | 'athletic';
  problemAreas?: ('belly' | 'arms' | 'chest' | 'back' | 'legs' | 'glutes' | 'whole')[];
}

// Self-serve weight goal, set once at onboarding (mandatory alongside
// current weight) and read by the dashboard/goals page to show ongoing
// progress toward it. Separate from ClientGoal (goals/{goalId} collection)
// deliberately — that collection is coach/admin-authored only per
// firestore.rules (`allow create: if isAdminOrOwnTrainer(...)`), and this
// one needs to be self-serve at signup, before any coach relationship
// necessarily exists.
export interface WeightGoal {
  startWeightKg: number;
  targetWeightKg: number;
  startedAt: string;          // ISO date, set once at onboarding
  estimatedTargetDate: string; // ISO date — startedAt + the timeline estimate shown at onboarding
  direction: 'lose' | 'gain' | 'maintain';
}

// From the trainer's fitness medical questionnaire — collected during
// onboarding, visible to the trainer/admin on the client's profile, never
// shown to other users.
export interface MedicalHistoryAnswers {
  bodyFatPercent?: number;
  bloodPressure?: string;
  restingHeartRate?: number;
  practicesSports?: boolean;
  sportsDetail?: string;
  movementDisorders?: boolean;
  movementDisordersDetail?: string;
  previousSurgeries?: boolean;
  previousSurgeriesDetail?: string;
  sportsInjuries?: boolean;
  sportsInjuriesDetail?: string;
  musculoskeletalProblems?: boolean;
  musculoskeletalProblemsDetail?: string;
  heartDisease?: boolean;
  heartDiseaseDetail?: string;
  otherMedicalConditions?: boolean;
  otherMedicalConditionsDetail?: string;
  smokes?: boolean;
  drinksAlcoholRegularly?: boolean;
  alcoholFrequency?: string;
  suffersFromStress?: boolean;
  takesSleepingPills?: boolean;
  takesPainMedication?: boolean;
  takesBetaBlockers?: boolean;
  eatsFattyOrSweetFoodsOften?: boolean;
  experiencesFoodCravings?: boolean;
  dailyFluidIntake?: string;
}

export type VerificationLevel = 'unverified' | 'verified';

export interface PRPost {
  id: string;
  userId: string;
  displayName: string;
  photoURL: string | null;
  exerciseName: string;
  weightKg: number;
  reps: number;
  note?: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'video';
  verificationLevel: VerificationLevel;
  // Content moderation gate, separate from the trust badge above: a post
  // stays hidden from the public feed (visible only to its own author)
  // until an admin approves it — so uploaded media can't go straight to
  // the whole community before anyone's looked at it.
  moderationStatus: 'pending' | 'approved' | 'rejected';
  likeCount: number;
  likedBy?: string[];
  createdAt: unknown;
}

// Private body-progress photo — visible only to its owner and staff (admin/trainer),
// enforced by firestore.rules, never surfaced anywhere public.
export interface ProgressPhoto {
  id: string;
  userId: string;
  photoUrl: string;
  note?: string;
  weightKg?: number;
  createdAt: unknown;
}

export interface UserProfile {
  id: string;
  /**
   * Set the first time the member is shown the welcome video, so it plays
   * once per ACCOUNT rather than once per browser. Absent on anyone who
   * predates the feature — those are backfilled at deploy so an existing
   * member is not greeted months into their membership.
   */
  welcomeVideoSeenAt?: unknown;
  /** When this account finished or skipped the app tour (components/app/AppTour). */
  appTourSeenAt?: unknown;
  displayName: string;
  email: string;
  photoURL: string | null;
  weightUnit: 'kg' | 'lbs';
  /** Set when the account was made inside the iPhone/Android app with store billing: no no-card calendar trial (lib/membership). */
  signupPlatform?: 'ios' | 'android';
  /** True while the account still has the random password quick sign-up gave it (lib/passwordSetup). */
  passwordPending?: boolean;
  /** The member's smallest weight jump in their unit; absent or null means automatic. */
  weightStep?: number | null;
  // Merged flat onto this doc by saveOnboardingData(OnboardingData) — real
  // fields on the document, just not previously reflected in this type.
  fitnessGoal?: FitnessGoal;
  experience?: ExperienceLevel;
  /** The kit tier answered in onboarding (merged flat, like the fields above). */
  equipment?: EquipmentType;
  /** Individual equipment items ticked in onboarding or on the profile. See lib/equipment. */
  equipmentItems?: string[];
  limitations?: string;
  avoidAreas?: string[];
  sessionMinutes?: OnboardingData['sessionMinutes'];
  trainingFor?: OnboardingData['trainingFor'];
  occupation?: OnboardingData['occupation'];
  blocker?: OnboardingData['blocker'];
  priority?: OnboardingData['priority'];
  bodyType?: OnboardingData['bodyType'];
  problemAreas?: OnboardingData['problemAreas'];
  // Only present on accounts that answered these during onboarding, back
  // when the health screening lived there — it's collected on the 1:1
  // coaching application form now, and prefilled from here when present.
  medicalHistory?: MedicalHistoryAnswers;
  role: 'user' | 'trainer' | 'admin';
  trainerId?: string;        // uid of the owning trainer / tenant
  createdAt: unknown;
  lastActive: unknown;
  /** Marketing consent. Missing = allowed; the member turns it off in Settings or via any unsubscribe link. */
  emailPrefs?: { marketing?: boolean; updatedAt?: unknown };
  /** Which funnel steps have been sent, so none sends twice. */
  emailSeq?: { onboardingAbandon?: Record<string, unknown>; winBack?: Record<string, unknown> & { anchor?: number } };
  lastLoginAt?: unknown;
  goals?: UserGoals;
  /** Program changes spent against PROGRAM_SWITCH_ALLOWANCE. */
  programSwitchesUsed?: number;
  statsCache?: StatsCache;  // derived — computed by events engine
  // Written only by /api/community/notify (admin SDK); rules block self-writes.
  communityStats?: { posts?: number; likesReceived?: number };
  // One freeze grants automatically every 7 days and absorbs a single missed
  // day without breaking the streak — spent (available -> false) the moment
  // it actually saves a gap, not just for holding one.
  streakFreeze?: { available: boolean; lastGrantedAt: unknown; lastUsedAt?: unknown };
  // Taste-then-paywall: a non-member gets exactly one real, successful use of
  // each locked AI tool before the paywall shows on subsequent visits —
  // people convert far better after they've already seen the tool work for
  // them. Keyed by the same feature id PaywallGate/MembershipConfig use
  // ('barcode' | 'nutrition-ai' | 'meal-planner'). Set true only after an
  // actual successful result, not just for opening the page.
  aiTaste?: Record<string, boolean>;
  activeProgram?: ActiveProgram;
  // Per-program progress snapshots, keyed by programId — every program the
  // user has ever enrolled in keeps its own saved position here, so
  // switching `activeProgram` to a different program never has to destroy
  // progress the way overwriting a single global pointer used to. Whichever
  // program is currently active is mirrored into `activeProgram` above (so
  // every existing screen that reads `profile.activeProgram.*` keeps
  // working unchanged) — this map is the actual source of truth for a
  // program's progress once the user has switched away from it at least
  // once. A program the user has never switched away from yet may not have
  // an entry here at all; its live progress is simply `activeProgram`.
  programProgress?: Record<string, ProgramProgressSnapshot>;
  /** Lasting exercise swaps, per program, keyed by the original exercise (lib/programSwaps). The program itself is never changed. */
  programSwaps?: Record<string, Record<string, { from: string; name: string; videoUrl?: string }>>;
  onboardingComplete?: boolean;
  onboarding?: OnboardingData;
  // One-time flag — the streak flame's "ignition" welcome animation on the
  // dashboard fires once, right after onboarding, then never again. Stored
  // in Firestore (not localStorage) so it's a true once-ever moment across
  // every device, not just the one they onboarded on.
  flameIgnited?: boolean;
  /**
   * Programs this member has already seen the completion moment for.
   *
   * A list, not a boolean: finishing a second program should celebrate
   * again. Written with arrayUnion so two devices finishing together
   * cannot clobber each other's entry.
   */
  celebratedPrograms?: string[];
  /** See NextProgramPlan. Server-written; stale once activeProgram moves on. */
  nextProgram?: NextProgramPlan;
  assignedNutritionPlan?: NutritionPlan;
  achievements?: string[];
  /** Server-written only (api/admin/challenges/review). */
  challengeBadges?: ChallengeBadge[];
  questsCompleted?: string[];
  prBan?: { until: unknown /* Timestamp | null; null = indefinite */; bannedAt: unknown };
  /** Admin-set. Muted members can read and like in channels but not post or reply. */
  channelMute?: { until: unknown /* Timestamp | null; null = until cleared */; mutedAt: unknown };
  // Set once, server-side only (Stripe webhook), the first time this
  // account actually uses a trial (free or paid) via Stripe checkout — see
  // api/stripe/plan-checkout's alreadyUsedTrial check. Never client-writable
  // (see firestore.rules' self-update blocklist).
  trialUsedAt?: unknown;
  /** Server-written by api/stripe/plan-checkout when a Stripe session is
   *  created; read by the hourly job for the abandoned-checkout email. */
  checkoutIntent?: {
    planId: string; planName: string; months: number;
    amountLabel: string; trialLabel: string | null; startedAt: unknown;
  };
  checkoutRecoveryEmailSentAt?: unknown;
  checkoutRecoveryFollowupSentAt?: unknown;
  xp?: number;
  powerLevel?: number;
  currentWeightKg?: number;
  weightGoal?: WeightGoal;
  purchasedProgramIds?: string[];
  banned?: boolean;
  // Email-code 2FA, opt-in via Settings. twoFactorPendingSince is set the
  // moment a code is issued at login and cleared on successful verification
  // — (app)/layout.tsx redirects to /verify-2fa whenever it's set, so a
  // user can't navigate past the code screen just by hitting back/a
  // bookmark while a login is mid-verification.
  twoFactorEnabled?: boolean;
  twoFactorPendingSince?: unknown;
  // Where codes actually get sent — falls back to the account's login email
  // when unset. Exists because a login email isn't always a real inbox
  // (e.g. a domain configured for the app but never hooked up to receive
  // mail); this lets 2FA codes go somewhere that's actually monitored.
  twoFactorEmail?: string;
  membership?: {
    status: 'active' | 'none';
    expiresAt?: unknown;
    grantedBy?: string;
    planId?: string;
    planName?: string;
    stripeSubscriptionId?: string;
    cancelAtPeriodEnd?: boolean;
  };
  // Separate from `membership` — a user can hold both an active membership
  // plan AND an active 1:1 coaching plan simultaneously (coaching is a paid
  // add-on tier, not a replacement). They're two independent Stripe
  // subscriptions; tracking them in one shared field meant buying the
  // second one silently overwrote the first's subscription ID, making it
  // impossible to cancel through the app and — worse — un-cancelable by
  // account deletion too, leaving an orphaned subscription still billing
  // a deleted account's card indefinitely.
  coaching?: {
    status: 'active' | 'none';
    expiresAt?: unknown;
    planId?: string;
    planName?: string;
    stripeSubscriptionId?: string;
    cancelAtPeriodEnd?: boolean;
  };
  stats: {
    streak: number;
    powerLevel: number;
    totalWorkouts: number;
    totalWeightLifted: number;
    totalMealsLogged?: number;
  };
  fasting?: FastingSession | null;
  daysWithoutGoals?: DaysWithoutGoal[];
  /** Members this one has blocked (lib/moderation): their posts are hidden. */
  blockedUserIds?: string[];
  blockedNames?: Record<string, string>;
}

export interface FastingSession {
  startedAt: unknown;   // Firestore Timestamp
  goalHours: number;
}

export interface DaysWithoutGoal {
  id: string;
  label: string;        // e.g. "Smoking", "Porn", or a custom short goal
  startedAt: unknown;    // Firestore Timestamp — resets on relapse
}

export interface SystemConfig {
  appName: string;
  trainerName: string;
  trainerEmail: string;
  themeColor: string;
  trainerId?: string;
  stripePublishableKey?: string;
  openaiModel?: string;
  videoGreetingUrl?: string;
  logoUrl?: string;
  pwaInstallBannerEnabled?: boolean; // admin can disable the install banner
  /** Store listing URLs. Empty until the listing is live; every "Get the app" button hides itself while empty. */
  androidAppUrl?: string;
  iosAppUrl?: string;
  /** Marketing email sequences, each switchable by the admin. Missing = on. */
  emailSequences?: { leadTips?: boolean; freePlanFollowUp?: boolean; quizAbandon?: boolean; onboardingAbandon?: boolean; winBack?: boolean };
  /** The free-plan lead magnet: which program drips, for how long, and the page copy. */
  freePlan?: {
    enabled?: boolean;
    /** Program the bare /free-plan URL shows; must be one of `offers`. */
    programId?: string;
    programName?: string;
    days?: number;
    /** Every program on offer, each with its own /free-plan/<id> page. */
    offers?: { id: string; name: string; headline?: string; subheadline?: string }[];
    /** Legacy single-offer copy; read as the default offer's when `offers` is absent. */
    headline?: string;
    subheadline?: string;
  };
  vapidPublicKey?: string; // stored in Firestore so client can subscribe
  landingPage?: LandingPageConfig;
  barcodeScanDailyLimit?: number; // default 20 if unset
  foodAnalysisDailyLimit?: number; // default 20 if unset
  mealIdeasDailyLimit?: number; // default 15 if unset
  /** Photos and clips one member may upload to the community per day. Default 20. */
  communityUploadsDailyLimit?: number;
  /** Hold new PR Wall posts for admin review before they show. Default off: posts go live at once. */
  prWallReview?: boolean;
  /** Which service sends email. Default resend. Keys live in system/secrets. */
  emailProvider?: 'resend' | 'brevo';
  /** The admin's email switches: pause marketing, send hour, one switch per kind. See lib/emailControls. */
  emailControls?: { pauseMarketing?: boolean; sendHour?: number; kinds?: Record<string, boolean> };
  b2bLandingPage?: B2BLandingConfig;
  /** Admin-editable copy on the onboarding reveal. Defaults in lib/onboardingIntake. */
  onboardingCopy?: { whyPrice?: string; offerStack?: { title: string; body: string }[] };
}

// A separate landing page for the B2B/white-label pitch (trainers, coaches,
// gym owners) — same visual system as the consumer landing page, but its
// own copy/hero/pricing so the two audiences never see the wrong pitch.
export interface B2BLandingConfig {
  badgeText: string;
  headlineLine1: string;
  headlineLine2: string;
  subheadline: string;
  ctaPrimaryLabel: string;
  heroImageUrl?: string;
  heroDemoVideoUrl?: string;
  heroDemoPosterUrl?: string;
  reasons: { title: string; desc: string }[];
  // Explains this is a real installable PWA (home-screen icon, works
  // offline-ish, push notifications) — not "just a website" — and why
  // that beats a native App Store / Play Store app for this use case.
  pwaHeadline: string;
  pwaSubheadline: string;
  pwaPoints: { label: string; native: string; pwa: string }[];
  // "Build it yourself" vs "buy it" comparison strip — the core price
  // justification (a from-scratch build costs vastly more in money/time).
  comparisonHeadline: string;
  comparisonPoints: { label: string; diy: string; us: string }[];
  pricingTiers: {
    name: string;
    price: string;      // e.g. "2,997" — free-text so admin can put "Custom" etc.
    period: string;      // e.g. "one-time"
    description: string;
    features: string[];
    highlighted?: boolean;
  }[];
  guaranteeText?: string;
  /** Optional monthly care plan line shown under the prices. */
  carePlanText?: string;
  faqs: { q: string; a: string }[];
  finalCtaHeadline: string;
  finalCtaSubtext: string;
}

// A lead submitted from the B2B landing page's "Book a Demo" / "Get Started"
// form — reviewed manually in the admin panel (this business is a
// sales-assisted, manually-provisioned white-label service, not instant
// self-serve signup, so there's no Stripe checkout on this page).
export interface TrainerLead {
  id: string;
  name: string;
  email: string;
  businessName?: string;
  phone?: string;
  message?: string;
  clientCount?: string;
  status: 'new' | 'contacted' | 'closed';
  createdAt: unknown;
}

// A visitor's email captured by the exit-intent modal on the consumer
// landing page — before they abandon the quiz/checkout, not a submitted
// application like TrainerLead. Purely for a later "come back and finish"
// nudge email; reviewed manually in the admin panel same as trainerLeads.
export interface LandingLead {
  id: string;
  email: string;
  createdAt: unknown;
}

export interface LandingFeature {
  title: string;
  desc: string;
  // Optional plan name shown as a small tag on the feature card, for
  // anything that is NOT included in the entry-level plan — barcode
  // scanning, for one, is a higher-tier feature. The landing page sells
  // every feature in one grid, so without this an entry-plan buyer pays
  // expecting a feature they are gated out of the moment they sign in,
  // which is a refund request and a support ticket rather than a sale.
  // Free text on purpose: it is matched to whatever the plans are actually
  // called in the admin panel, and plan names are admin-editable.
  tierNote?: string;
}

export interface StackComparisonRow {
  /** The app a member would otherwise pay for, e.g. "MyFitnessPal Premium". */
  name: string;
  /** What that app is being paid for — the thing we also do. */
  replaces: string;
  /** That vendor's listed price per month, in `currency`. */
  pricePerMonth: number;
  /** ISO code, e.g. 'USD'. Rows may differ; the section handles that. */
  currency: string;
}

export interface StackComparison {
  enabled?: boolean;        // default true when rows exist
  heading?: string;
  subheading?: string;
  rows: StackComparisonRow[];
  /** "Vendor list prices as of September 2026" — shown under the table. */
  asOf?: string;
}

export interface LandingPageConfig {
  badgeText: string;
  headlineLine1: string;
  headlineLine2: string; // shown in the accent color, second line of the hero
  subheadline: string;
  ctaPrimaryLabel: string;
  ctaSecondaryLabel: string;
  features: LandingFeature[];       // title/desc editable; icon/color stay fixed by position
  socialProof: string[];
  quoteText: string;
  quoteAuthor: string;
  finalCtaHeadline: string;
  finalCtaSubtext: string;
  programsToShow?: number; // how many programs to display in the landing page's Programs section — unset/0 means show all
  // Empty by default and hidden until an admin adds real ones — inventing
  // fake customer quotes and presenting them as genuine is deceptive
  // marketing regardless of which app it's on, so this only ever shows
  // whatever a real admin actually typed in.
  testimonials?: { name: string; quote: string }[];
  heroImageUrl?: string; // optional background image behind the hero section
  heroDemoVideoUrl?: string; // optional product-demo video shown in the hero as a "Watch Demo" player
  heroDemoPosterUrl?: string; // poster frame for the demo video, shown before play + while it loads
  screenshotUrls?: string[]; // real in-app screenshots shown in a "See It In Action" gallery on the landing page
  // Empty by default and hidden until an admin adds real ones — same
  // never-fabricate rule as testimonials above, just for member transformation
  // photos instead of quotes.
  transformationPhotos?: { imageUrl: string; caption?: string }[];
  /**
   * "What it replaces" — the separate paid apps a member would otherwise
   * stack, each with the price that vendor actually lists, totalled next
   * to our lowest monthly price.
   *
   * Every row carries its own currency. The total is only shown when all
   * rows share one, and the "you save" line only when that currency is the
   * one our plans are priced in — adding £ to $ and calling it a saving is
   * exactly the kind of number that gets a comparison page reported.
   * Prices here are claims about other companies, so they are admin-edited
   * with a visible "as of" date rather than baked into a build.
   */
  stackComparison?: StackComparison;
}

export interface Channel {
  id: string;
  name: string;
  description?: string;
  emoji?: string;
  createdBy: string;
  pinnedPostId?: string;
  trainerId?: string;
  photoUploadEnabled: boolean;
  // Clips are opt-in per channel and default OFF. A photo costs a moderator
  // two seconds to check; a 30-second clip costs thirty and cannot be
  // skimmed, so a busy channel with video on is a moderation load nobody
  // signed up for. Channels that want evidence (a PT test, a form check)
  // turn it on deliberately.
  videoUploadEnabled?: boolean;
  // How many photos/clips one post may carry, as a swipeable carousel.
  // Absent means 1, which is what every channel did before carousels
  // existed. Capped at MAX_MEDIA_PER_POST; the rules enforce the same cap.
  maxMediaPerPost?: number;
  slowModeDays: 0 | 7 | 21 | 30;
  allowUserPosts: boolean; // false = announcement-only channel, admin/trainer posts only
  // 'ideas' turns the channel into a feature-request board: every post is a
  // suggestion, the heart becomes an upvote, the feed sorts by votes and the
  // admin can stamp each idea with a status. Absent means a normal chat
  // channel, which is what every channel was before boards existed.
  kind?: ChannelKind;
  // Admin-set position in the list, 0 first. Channels without one sort
  // after the ordered ones, alphabetically, which is how the list always
  // read before ordering existed.
  sortOrder?: number;
  postCount: number;
  createdAt: unknown;
}

export type ChannelKind = 'chat' | 'ideas';

/** Where an idea stands. Set by the admin only; absent means "open". */
export type IdeaStatus = 'planned' | 'building' | 'shipped' | 'declined';
export const IDEA_STATUSES: readonly IdeaStatus[] = ['planned', 'building', 'shipped', 'declined'];
export const IDEA_STATUS_LABEL: Record<IdeaStatus, string> = {
  planned: 'Planned',
  building: 'Building',
  shipped: 'Shipped',
  declined: 'Not now',
};

/** Hard ceiling on carousel length, whatever a channel is set to. Ten is
 *  Instagram's number and also the number of slots the rules check. */
export const MAX_MEDIA_PER_POST = 10;

/** One photo or clip in a post's carousel. */
/** A soundtrack for the breathing screen, uploaded by an admin. */
export interface BreathTrack {
  id: string;
  title: string;
  /** Public file URL (R2 or Firebase Storage). Played through /api/media/audio. */
  url: string;
  durationSeconds?: number;
  order: number;
  createdAt?: unknown;
}

export interface PostMedia {
  url: string;
  type: 'image' | 'video';
  /** Still frame for a clip; see ChannelPost.posterURL. */
  posterURL?: string;
}

// ── Challenges ─────────────────────────────────────────────────────────────
// A challenge is its own space: brief + carousel at the top, an Enter button,
// and a feed only entrants can post to. Kept apart from channels so twenty
// challenges do not become twenty threads tangled through general chat.

export type ChallengeStatus = 'draft' | 'live' | 'closed';
/** What a submission's result is. Drives the input, the unit and how the
 *  board sorts: time ascending, everything else descending. */
export type ChallengeResultType = 'time' | 'reps' | 'load' | 'distance' | 'done';
export type ChallengeDifficulty = 'standard' | 'hard' | 'brutal';

/** The foil colours a challenge pack can be printed on (public/ripz/<color>_back.webp). */
export type PackColor = 'gold' | 'blue' | 'green' | 'red' | 'purple' | 'teal' | 'steel';
/** What is printed on a challenge's pack. Every line is optional: missing
 *  ones are worked out from the title and brief (lib/challengePack). */
export interface ChallengePackPrint { color?: PackColor; big?: string; mid?: string; small?: string }
/** 'single' is a one-off test with a result; 'daily' runs for a number of days. */
export type ChallengeKind = 'single' | 'daily';
export type DailyTaskUnit = 'check' | 'reps' | 'seconds' | 'minutes';
/** One pack of a daily challenge: a thing to do on a day. With a range the
 *  pack deals a number that climbs from the start range to the end range
 *  over the challenge; 'check' is simply done or not done. */
export interface ChallengeTask {
  id: string;
  title: string;
  color: PackColor;
  unit: DailyTaskUnit;
  startMin?: number; startMax?: number;
  endMin?: number; endMax?: number;
}
/** A member's progress through a daily challenge, kept on their entry. */
export interface DailyRecord {
  /** Local calendar date of day 1, 'YYYY-MM-DD'. */
  startedOn: string;
  /** Per day number: the date it was logged on and what was done (task id → amount, 1 for a tick). */
  log: Record<string, { date: string; done: Record<string, number> }>;
  /** How many times the member has started over. */
  restarts?: number;
  /** The level chosen at the start, when the challenge offers levels. */
  level?: 'beginner' | 'intermediate' | 'advanced';
  /** Day number the current level started on (1 when never changed). */
  levelSince?: number;
  /** The level held before the last move up. */
  levelFrom?: 'beginner' | 'intermediate' | 'advanced';
}
/** The card a challenge result carries into a community channel post. */
export interface ChallengeCard {
  challengeId: string;
  title: string;
  color: PackColor;
  big: string;
  mid?: string;
  /** The headline: "52 reps", "Day 12 of 75", "Finished". */
  line: string;
  sub?: string;
  verified?: boolean;
  /** Level the member is doing it at, and the badge earned on a finish. */
  level?: 'beginner' | 'intermediate' | 'advanced';
  tier?: 'bronze' | 'silver' | 'gold';
}

export interface Challenge {
  id: string;
  title: string;
  /** One or two lines under the title, the hook. */
  brief: string;
  /** The full rules, shown under the carousel. Plain text, newlines kept. */
  rules?: string;
  category?: string;
  difficulty: ChallengeDifficulty;
  /** The carousel, same shape as a post's. */
  media: PostMedia[];
  loadoutMen?: string;
  loadoutWomen?: string;
  resultType: ChallengeResultType;
  /** Label over the result input, e.g. "Time to rung 20". */
  resultLabel?: string;
  status: ChallengeStatus;
  startsAt?: unknown;
  endsAt?: unknown;
  /** Counters bumped by members under narrow rules (exactly +1), so the
   *  card can say "38 entered · 12 finished" without a count query. */
  entryCount: number;
  submissionCount: number;
  verifiedCount: number;
  /** XP a verified finisher receives. Set per challenge by the admin;
   *  DEFAULT_CHALLENGE_XP when absent. Awarded server-side on verification. */
  xpReward?: number;
  /** Shown as the banner at the top of every member's home screen while
   *  live. At most one challenge carries it; the admin list sets it. */
  featuredOnHome?: boolean;
  /** The print on this challenge's foil pack. */
  pack?: ChallengePackPrint;
  /** true: a result only counts once an admin has verified it. Absent or
   *  false: it counts, pays XP and joins the board as soon as it is sent. */
  requireReview?: boolean;
  /** Community channel results are posted into. Absent: the channel whose
   *  name contains "challenge". */
  postChannelId?: string;
  kind?: ChallengeKind;
  // ── daily challenges only ──
  /** Length in days (7, 30, 75, 90 ...). */
  days?: number;
  /** Missed days forgiven before the run fails. */
  restPasses?: number;
  /** 'all': every pack every day. 'pick': any one pack a day. 'rotate': one
   *  pack a day, taken in order (day 1 the first, day 2 the second, round again). */
  taskMode?: 'all' | 'pick' | 'rotate';
  /** Members choose beginner, intermediate or advanced when they start, and
   *  the numbers scale down for the first two. Advanced is the full amount. */
  levels?: boolean;
  tasks?: ChallengeTask[];
  createdBy: string;
  createdAt: unknown;
  updatedAt?: unknown;
}

export const DEFAULT_CHALLENGE_XP = 100;

/** One verified finish, stamped on users/{uid}.challengeBadges by the
 *  review route. The profile shows these as a strip. */
export interface ChallengeBadge {
  challengeId: string;
  title: string;
  result?: string;
  earnedAt: unknown;
  /** Bronze, silver or gold, for a daily challenge finished at a level. */
  tier?: 'bronze' | 'silver' | 'gold';
}

export type ChallengeEntryStatus = 'entered' | 'submitted' | 'verified' | 'rejected';

/** challenges/{id}/entries/{uid} — one per member, keyed by uid so entering
 *  twice is a no-op and the rules can check membership with one exists(). */
export interface ChallengeEntry {
  id: string;
  challengeId: string;
  userId: string;
  displayName: string;
  photoURL?: string;
  status: ChallengeEntryStatus;
  /** Result as typed ("14:32", "18 rungs"), for display. */
  result?: string;
  /** Result as a number in the challenge's unit (seconds, reps, kg, m) so
   *  the board can sort. */
  resultValue?: number;
  proof?: PostMedia[];
  note?: string;
  enteredAt: unknown;
  submittedAt?: unknown;
  reviewedAt?: unknown;
  reviewNote?: string;
  /** Set by the reminder cron so nobody is nagged twice. */
  remindedAt?: unknown;
  /** Daily challenges: the day-by-day record. Written by the server. */
  daily?: DailyRecord;
  /** Furthest day completed, for the board. */
  dayReached?: number;
  /** Best badge earned on this challenge. */
  tier?: 'bronze' | 'silver' | 'gold';
  /** Days already posted to the community channel ('done' for the finish). */
  sharedDays?: string[];
  /** The community channel post carrying this entry's result card. */
  channelPostId?: string;
}

/** challenges/{id}/posts — the challenge feed. Same shape as a channel post
 *  so FeedCarousel and the like/delete flows carry over; a submission is a
 *  post with `submission` set, which the feed renders as a result card. */
export interface ChallengePost {
  id: string;
  challengeId: string;
  userId: string;
  userDisplayName: string;
  userPhotoURL?: string;
  userIsAdmin?: boolean;
  /** Author was on the yearly Hero plan when posting (gold badge). */
  userIsHero?: boolean;
  content: string;
  media?: PostMedia[];
  submission?: { result: string; resultValue?: number };
  likes: string[];
  createdAt: unknown;
}

export interface ChannelPost {
  id: string;
  channelId: string;
  userId: string;
  userDisplayName: string;
  userPhotoURL?: string;
  // Denormalized at write time (like userDisplayName) rather than looked up
  // per-render — a regular member can't read the admin's users/{uid} doc
  // anyway (see firestore.rules), so this is the only way the badge could
  // render for anyone but the admin's own client.
  userIsAdmin?: boolean;
  /** Author was on the yearly Hero plan when posting (gold badge). */
  userIsHero?: boolean;
  content: string;
  /** URL of the attached photo OR clip — named imageURL for the posts that
   *  already exist with that field. mediaType says which it is. */
  imageURL?: string;
  /** Absent on every post written before clips existed: treat as an image. */
  mediaType?: 'image' | 'video';
  /** Still frame for a clip, captured in the browser at upload time so the
   *  feed shows the video instead of a black rectangle before playback. */
  posterURL?: string;
  /** The full carousel, in order. imageURL/mediaType/posterURL above are
   *  always a copy of media[0], so everything that only knows about a single
   *  attachment (pinned previews, older clients) keeps working unchanged. */
  media?: PostMedia[];
  /** Set when a reply has been edited by its author — shown as a small
   *  "edited" marker so a rewritten reply is never passed off as original. */
  editedAt?: unknown;
  likes: string[];
  replyCount: number;
  replyTo?: string | null;
  // Set when this reply answers ANOTHER reply rather than the post itself.
  // Threads are capped at two visible levels (post -> reply -> reply), the
  // same shape Facebook uses: a reply to a nested reply is stored against
  // the same top-level parent so a thread can never run away sideways on a
  // phone. Absent on top-level replies and on posts.
  parentReplyId?: string | null;
  pinned?: boolean;
  /** Ideas boards only: where the admin says this suggestion stands. In an
   *  ideas channel `likes` doubles as the vote list, one uid per vote. */
  status?: IdeaStatus;
  /** A challenge result shared into the channel; written by the server. */
  challengeCard?: ChallengeCard;
  createdAt: unknown;
}

export interface ProgramDay {
  label: string;       // e.g. "Push Day", "Pull Day", "Rest"
  isRest: boolean;
  exercises: Exercise[];
}

/**
 * A week-ranged block within a long program — e.g. "Weeks 1-4: Base
 * Building" — each with its own 7-element weekly pattern. Lets a 90-day
 * program actually vary what it trains over time instead of one 7-day
 * template repeating for the program's entire length. `startWeek`/`endWeek`
 * are 1-indexed and inclusive. Optional: a program with no phases just uses
 * its top-level `schedule` for every week, exactly as before.
 */
export interface ProgramPhase {
  id: string;
  label: string;
  startWeek: number;
  endWeek: number;
  schedule: ProgramDay[];
}

export interface Program {
  id: string;
  name: string;
  description: string;
  level: 'beginner' | 'intermediate' | 'advanced';
  goal: 'strength' | 'hypertrophy' | 'endurance' | 'weight-loss' | 'general';
  weeks: number;
  /**
   * No end date: the one weekly template repeats for as long as the member
   * stays on it. It never completes and shows no "Day X of Y". `weeks` still
   * holds a number for older code but is not a length; read the length
   * through lib/programLength.
   */
  ongoing?: boolean;
  /**
   * Ongoing programs only: how many weeks run before it starts again at
   * week 1. 1 (or unset) is one repeating week; more is a repeating cycle
   * whose weeks are laid out with `phases` covering 1..cycleWeeks.
   */
  cycleWeeks?: number | null;
  daysPerWeek: number;
  exercises: Exercise[];  // flat fallback list used by session page
  schedule?: ProgramDay[]; // 7-element Mon–Sun weekly pattern (index 0 = Monday); phases[0]'s schedule when phases are used
  phases?: ProgramPhase[]; // when present, overrides `schedule` per week range — see ProgramPhase
  createdBy: string;
  trainerId?: string;
  isPublic: boolean;
  isPremium?: boolean; // requires active membership to access
  price?: number;      // one-time USD price for individual purchase (alternative to membership gate)
  targetGender?: 'male' | 'female' | 'anyone'; // display label; defaults to 'anyone' if unset
  /**
   * Exactly which equipment answers this program is offered to.
   *
   * The admin ticks Minimal / Home / Full gym in the builder; a member is
   * matched only if their own answer is in this list. Explicit and total —
   * it can say "home only, never give this to gym members", which a single
   * minimum-kit setting cannot.
   *
   * When absent the matcher falls back to inferring a tier from exercise
   * NAMES and offering the program to that tier and above. That inference
   * is fragile — one "Rowing Machine" or a bare "Romanian Deadlift" reads
   * as a full gym — which is why setting this explicitly is preferred.
   */
  suitableEquipment?: ('minimal' | 'home' | 'full-gym')[];
  /** Superseded by suitableEquipment; still honoured by the tier inference. */
  equipmentTier?: 'minimal' | 'home' | 'full-gym';
  /**
   * Admin's thumb on the scale — the preferred pick for its goal.
   *
   * Onboarding scores programs on goal, level, days and equipment, and when
   * several tie the winner is effectively arbitrary. This lets a human say
   * which one should win: "for weight loss, send people here." Applies
   * within the program's own goal, not across goals.
   */
  priorityPick?: boolean;
  /**
   * The admin's own routing table: the onboarding goals this program should
   * be offered for, named directly.
   *
   * `goal` above is a category label ('hypertrophy', 'endurance') and the
   * matcher maps the five onboarding answers onto it. That mapping is a
   * guess made once, in code, and it is why "Selection Prep" quietly means
   * "anything tagged endurance" — an admin who wants their two selection
   * programs shown to people who picked Selection Prep has no way to say so.
   *
   * Listing an answer here says it outright: this program is a recommended
   * answer to that question. It scores above the category match, so an
   * explicit choice beats an inferred one, and it works ACROSS categories —
   * a program tagged 'strength' can be the recommendation for Build Muscle
   * if that is what the admin wants.
   *
   * Empty or missing means nothing changes: the category mapping decides,
   * exactly as before.
   */
  recommendedForGoals?: FitnessGoal[];
  /**
   * Who CAN be offered this program, by age. Same kind of rule as
   * suitableEquipment — a fact about the member, applied as an exclusion
   * before scoring — so a program written for people over fifty is never
   * handed to a 25-year-old, and gets a small edge for a 60-year-old over
   * an otherwise equal general program. Empty or missing means any age.
   * A member who did not give an age is never excluded by this.
   */
  ageBrackets?: AgeBracket[];
  imageUrl?: string; // cover image shown on the landing page & program lists
  /**
   * The admin's hand-picked sequel: the program a member is moved on to
   * when they finish this one. When unset, the matcher chooses the next
   * step up for the member's goal (see lib/nextProgram).
   */
  nextProgramId?: string;
}

/**
 * The program already chosen for a member's next phase.
 *
 * Decided server-side (api/programs/next) once the active program is in
 * its last stretch, so the end of a program is never an empty screen with
 * a library under it. `forProgramId` ties the plan to the program it
 * follows: a plan made for a program the member has since left is stale
 * and ignored.
 */
export interface NextProgramPlan {
  programId: string;
  programName: string;
  weeks: number;
  /** The next program has no end date (see Program.ongoing). */
  ongoing?: boolean;
  daysPerWeek: number;
  forProgramId: string;
  decidedAt: unknown;
  /** 'sequence' = admin-set sequel · 'matched' = ranked by the matcher · 'repeat' = nothing else fit */
  reason: 'sequence' | 'matched' | 'repeat';
}

export interface Exercise {
  id: string;
  name: string;
  sets: number;
  reps: number | string;
  restSeconds: number;
  /**
   * How hard the set should feel, 6-10 (Rate of Perceived Exertion).
   *
   * The admin builder has always had an RPE slider, the AI generator prompt
   * has always asked for one, and both wrote it into the program document —
   * but it was never on this type and the workout screen never showed it, so
   * every member saw "4 sets x 8 reps" with no indication of whether that
   * meant comfortable or close to failure. For strength work that is the most
   * important instruction on the page, and it was being collected and thrown
   * away at the last step.
   */
  rpe?: number;
  notes?: string;
  muscleGroup?: string;
  isCardio?: boolean;
  cardioDurationSeconds?: number; // duration per set for cardio exercises
  isHiit?: boolean;               // interval-style cardio — work/rest rounds instead of one flat timer
  hiitWorkSeconds?: number;
  hiitRestSeconds?: number;
  hiitRounds?: number;
  videoUrl?: string;             // Firebase Storage download URL from exercise library
  /** Set only when a member's own lasting swap replaced the program's exercise (lib/programSwaps). Never stored on a program. */
  swappedFrom?: string;
  /** The program's own reps behind that swap. */
  programReps?: number | string;
}

export interface ExerciseVideo {
  id: string;
  name: string;                 // canonical name e.g. "Barbell Back Squat"
  aliases: string[];            // alternate names for AI matching
  muscleGroups: string[];
  equipment: string[];
  videoUrl: string;
  thumbnailUrl?: string;
  uploadedAt: unknown;
  uploadedBy: string;
}

export interface WorkoutLog {
  id: string;
  userId: string;
  trainerId?: string;
  programId?: string;
  exercises: Array<{
    name: string;
    sets: Array<{ weight: number; reps: number; completed: boolean }>;
  }>;
  duration: number;
  calories: number;
  completedAt: unknown;
}

export interface Meal {
  id: string;
  userId: string;
  trainerId?: string;
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  loggedAt: unknown;
}

export interface Post {
  id: string;
  userId: string;
  trainerId?: string;
  userDisplayName: string;
  userPhotoURL?: string;
  content: string;
  imageURL?: string;
  likes: string[];
  commentCount: number;
  createdAt: unknown;
}

export type NotificationType =
  | 'manual' | 'auto_missed_workout' | 'auto_streak' | 'auto_milestone' | 'ai_motivation'
  | 'coaching_approved' | 'coaching_rejected' | 'pr_approved' | 'pr_rejected' | 'goal_assigned' | 'nutrition_plan' | 'message'
  | 'challenge_verified' | 'challenge_rejected' | 'challenge_live' | 'challenge_submitted'
  | 'community_like' | 'community_reply' | 'admin_signup';

export interface AppNotification {
  id: string;
  userId: string;
  trainerId?: string;
  title: string;
  body: string;
  type: NotificationType;
  read: boolean;
  createdAt: unknown;
  actionLabel?: string;  // e.g. "Pay for 1:1 Coaching"
  actionUrl?: string;    // e.g. "/profile?coachingPlanId=xxx"
}

export type GoalCategory = 'strength' | 'weight' | 'workouts' | 'nutrition' | 'custom';
export type GoalStatus = 'active' | 'completed' | 'missed';

// Trainer/admin-assigned goal for a specific client — a target the coach
// sets (e.g. "Bench 100kg", "Lose 5kg", "20 workouts this month"), which
// the client can then check in on themselves. Progress is a plain number
// the client updates manually rather than auto-derived from workoutLogs/
// weightLogs, since a goal can be anything (including non-numeric-feeling
// things like "run a 5k") and forcing every goal through one auto-tracked
// metric would make most goal types impossible to represent.
export interface ClientGoal {
  id: string;
  userId: string;
  trainerId?: string;
  title: string;
  description?: string;
  category: GoalCategory;
  targetValue?: number;
  currentValue?: number;
  unit?: string; // e.g. 'kg', 'workouts', 'reps' — freeform, blank for non-numeric goals
  targetDate?: string; // ISO date
  status: GoalStatus;
  createdBy: string; // trainer/admin uid
  createdAt: unknown;
  completedAt?: unknown;
}

// Simplified PT (physical training) test result — modeled on the classic
// 3-event military fitness test format (max push-ups, max sit-ups, timed
// run), scored on a generic 0-100-per-event benchmark scale. This is
// deliberately NOT presented as an official/classified Army ACFT or Marine
// PFT score (those are age/sex-banded and far more precise) — just a
// reasonable approximation for training purposes, clearly labeled as such.
export interface PtTestResult {
  id: string;
  userId: string;
  pushups: number;
  situps: number;
  runMinutes: number; // total run time in minutes (decimal), e.g. 11.5 = 11:30
  runDistanceMiles: 1.5 | 2;
  pushupsScore: number; // 0-100
  situpsScore: number; // 0-100
  runScore: number; // 0-100
  totalScore: number; // 0-300
  tier: 'needs-work' | 'solid' | 'strong' | 'elite';
  createdAt: unknown;
  // Optional unit-selection-standard mode (e.g. Spetsnaz Selection Prep) —
  // absent/'generic' on every pre-existing result, so old data keeps
  // rendering with the original 0-300 scoring path untouched. Any value
  // other than 'generic' is a unit id matched against UNIT_STANDARDS in
  // the PT Test page (not a fixed union — new units don't need a type change).
  standard?: 'generic' | string;
  /** Plank hold in seconds, for standards that test it (USMC PFT). */
  plankSeconds?: number;
  /** 20m multi-stage shuttle level, for standards that test it. */
  beepLevel?: number;
  pullups?: number;
  standardPassed?: boolean;
}

export type CoachingApplicationStatus = 'pending' | 'approved' | 'rejected';

export interface CoachingApplication {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  planId: string;
  planName: string;
  currentWeight: string;
  goals: string;
  experience: string;
  injuries: string;
  availability: string;
  // Health screening / lifestyle habits answers, collected on the coaching
  // application form (they used to be mandatory onboarding steps).
  medicalHistory?: MedicalHistoryAnswers;
  status: CoachingApplicationStatus;
  createdAt: unknown;
  reviewedAt?: unknown;
  reviewedBy?: string;
  rejectionReason?: string;
}

export interface AutoNotificationRule {
  id: string;
  enabled: boolean;
  label: string;
  description: string;
  schedule: 'daily' | 'weekly'; // cron frequency
}

export interface NotificationConfig {
  rules: Record<string, boolean>; // rule id → enabled
  aiMotivationEnabled: boolean;
  aiMotivationSchedule: 'daily' | 'weekly';
}

export interface CoachingPlan {
  id: string;
  name: string;
  description: string;
  priceMonthly: number;
  currency: string;       // 'USD' | 'EUR' | 'GBP'
  features: string[];     // bullet points shown to users
  active: boolean;
  // Which gated tools this specific plan unlocks — 'barcode' | 'nutrition-ai'
  // | 'meal-planner' | 'premium-programs'. Undefined/empty means "every
  // feature" (matches pre-existing plans, which had no restriction at all).
  featureAccess?: string[];
}

export interface NutritionPlanMeal {
  name: string;         // e.g. "Breakfast", "Lunch", "Post-Workout Snack"
  items: string[];      // e.g. "3 whole eggs + 2 egg whites", "1 cup oats with berries"
  calories?: number;
}

export interface NutritionPlan {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  meals: NutritionPlanMeal[];
  coachNotes?: string;
  assignedAt: unknown;
  assignedBy: string;   // trainer/admin uid
}

export interface MembershipConfig {
  enabled: boolean;
  // Deprecated single-tier fields — kept optional so old installs that
  // still have this data don't error, but the admin UI no longer edits
  // these. Replaced by MembershipPlan[] (multiple, fully admin-editable
  // tiers, each with its own price and feature access).
  planName?: string;
  description?: string;
  features?: string[];
  fee?: number;
  currency?: string;
  lockedFeatures?: string[];
  lockedProgramIds?: string[];
  fullLock: boolean; // lock entire app for non-members/non-trial users
  /** Theme a member sees until they pick their own (a ThemeId from lib/themes). Absent: the built-in default. */
  defaultTheme?: string;
  trialDays: 0 | 7 | 14 | 30; // trial length; grants full access to every feature regardless of plan
  discountPercent?: number;   // 1-100, applied to new checkouts while active
  discountExpiresAt?: string; // ISO datetime; discount inactive after this
  // MadMuscles-style paid trial: charge trialPriceCents immediately at
  // checkout instead of granting `trialDays` of free no-card access. When
  // this is on, the createdAt-based free-trial bypass (inTrial in
  // useFeatureAccess.ts/MembershipGuard.tsx, trialActive() in
  // firestore.rules) is disabled entirely — access is only ever granted
  // via an actual Stripe subscription (which itself starts in Stripe's
  // own 'trialing' status for `trialDays`, already treated as active
  // access by the webhook). Requires fullLock so the paywall/checkout
  // actually gets shown to someone with no subscription yet — enforced by
  // the admin UI, not just documented here.
  paidTrialEnabled?: boolean;
  trialPriceCents?: number; // e.g. 100 = $1.00, charged once at checkout
  // Card-up-front trial: the member goes through Stripe Checkout on day 0,
  // hands over a card, and gets `trialDays` free via Stripe's own
  // trial_period_days. Nothing is charged until the trial ends, and then it
  // bills automatically.
  //
  // The point is WHO decides on day 8. The createdAt-anchored free trial
  // (isInFreeTrial) grants access with no Stripe subscription at all, so
  // when it lapses the member hits a paywall and has to actively choose to
  // subscribe — an opt-IN at the exact moment the product stopped working.
  // With a card up front, day 8 is passive: they do nothing and become a
  // customer. Same 7 free days either way; very different conversion.
  //
  // Like paidTrialEnabled, this disables the createdAt-based free window
  // entirely — access comes only from a real Stripe subscription, which
  // starts in 'trialing' and is already treated as active by the webhook.
  // Mutually exclusive with paidTrialEnabled (which charges immediately);
  // paidTrialEnabled wins if both are somehow set.
  cardUpFrontTrial?: boolean;
}

export interface MembershipPlan {
  id: string;
  name: string;
  description: string;
  // Every term below is independently optional — an admin offering only a
  // yearly plan sets ONLY price12mo and leaves the rest unset; nothing
  // requires a monthly price to exist just because a longer term does. At
  // least one of the four must be set for the plan to be purchasable (each
  // is the TOTAL price for that whole term, not per-month — price6mo is
  // what's charged once for 6 months, billed on that cadence).
  priceMonthly?: number;
  price3mo?: number;
  price6mo?: number;
  price12mo?: number;
  currency: string; // e.g. 'USD'
  features: string[]; // bullet points shown on the pricing card
  // Which plan gets the "Most Popular" badge on the landing page and the
  // in-app paywalls. Previously not a real field at all — every pricing
  // card just badged whichever plan happened to be array index 0, with no
  // way for an admin to actually choose which one that was short of
  // deleting and recreating plans in a different order. At most one plan
  // should have this true at a time (enforced by the admin toggle, not by
  // this type) — if none do, callers fall back to index 0 so existing
  // installs keep behaving exactly as before.
  mostPopular?: boolean;
  // Which gated tools this plan unlocks — 'barcode' | 'nutrition-ai' |
  // 'meal-planner' | 'premium-programs'. Empty = every feature (the
  // default — a plan only restricts once an admin explicitly picks a
  // subset).
  featureAccess: string[];
  active: boolean;
}

export type PlanBillingPeriodMonths = 1 | 3 | 6 | 12;

export interface Conversation {
  id: string;
  adminId: string;
  userId: string;
  userDisplayName: string;
  userEmail: string;
  lastMessage: string;
  lastMessageAt: unknown;
  createdAt: unknown;
  unreadByUser: boolean;
  unreadByAdmin: boolean;
}

export interface Message {
  id: string;
  senderId: string;
  senderName: string;
  content: string;
  isFromAdmin: boolean;
  createdAt: unknown;
  // Support attachments only (coach DMs don't currently offer uploads).
  // Optional throughout, so every message written before this existed still
  // parses as a valid Message.
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentType?: string;
}

// ── Support tickets ────────────────────────────────────────────────────────
// Deliberately a separate collection from `conversations` rather than a flag
// on it. A conversation is a staff-initiated coach DM that no member may ever
// create (see firestore.rules); a support ticket is the exact opposite — the
// member opens it, and it carries a lifecycle (pending → ongoing → resolved)
// that a DM has no concept of. Folding the two together would have meant
// loosening the conversations create rule for everyone, which is the one rule
// standing between this app and member-to-member messaging.
export type SupportTicketStatus = 'pending' | 'ongoing' | 'resolved';

export interface SupportTicket {
  id: string;
  userId: string;
  userDisplayName: string;
  userEmail: string;
  subject: string;
  status: SupportTicketStatus;
  lastMessage: string;
  lastMessageAt: unknown;
  createdAt: unknown;
  unreadByUser: boolean;
  unreadByAdmin: boolean;
  resolvedAt?: unknown;
  resolvedBy?: string;
}

export interface NutritionAnalysis {
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  sugar?: number;
  salt?: number;
  /** Photo analysis only: what the estimate covers, e.g. "500 ml bottle". */
  portion?: string;
  /** Photo analysis only: a labelled product, where the barcode scan is more accurate. */
  packaged?: boolean;
}
