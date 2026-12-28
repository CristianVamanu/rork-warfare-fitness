'use client';
import { accountStatus, type AccountStatusInput } from '@/lib/accountStatus';
import { THEMES, DEFAULT_THEME } from '@/lib/themes';
import { OverviewDash } from '@/components/admin/OverviewDash';
export const dynamic = 'force-dynamic';

import { useState, useEffect, useRef, useMemo, Suspense } from 'react';
import { usePrivateMedia } from '@/hooks/usePrivateMedia';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  Users, Dumbbell, Activity, Settings, Shield, CreditCard, CheckCircle, AlertTriangle,
  MessageSquare, Send, ChevronLeft, ChevronRight, Ban, UserCheck, MicOff, Mic,
  Key, ExternalLink, Sparkles, Bell, Zap, Flame, Trophy, RefreshCw, Plus, Edit2, Trash2, TrendingUp,
  Video, Upload, X as XIcon, Play, Apple, Wand2, Rocket, User, Download, Target, Search, Mail, Star, Lightbulb, ArrowUp, ArrowDown, ArrowUpToLine,
  Flag,
} from 'lucide-react';
import { IdeasPanel } from '@/components/admin/IdeasPanel';
import { collection, getDocs, query, where, orderBy, Timestamp, doc as fsDoc, getDoc as fsGetDoc, updateDoc as fsUpdateDoc, deleteField } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { RestorePanel } from '@/components/admin/RestorePanel';
import { Demo3DLibrary } from '@/components/admin/Demo3DLibrary';
import { PromoCodesPanel } from '@/components/admin/PromoCodesPanel';
import { EmailsPanel } from '@/components/admin/EmailsPanel';
import { AiBalancePanel } from '@/components/admin/AiBalancePanel';
import { Mail as MailIcon } from 'lucide-react';
import { DailyBriefPanel } from '@/components/admin/DailyBriefPanel';
import { LeadsPanel } from '@/components/admin/LeadsPanel';
import { FunnelPanel } from '@/components/admin/FunnelPanel';
import { RetentionPanel } from '@/components/admin/RetentionPanel';
import { ErrorsPanel } from '@/components/admin/ErrorsPanel';
import { downloadCsv } from '@/lib/csv';
import { AdminShell } from '@/components/admin/AdminShell';
import { ADMIN_TAB_BY_ID, ADMIN_ROUTE_TABS, adminGroups } from '@/components/admin/nav';
import { StatTile, Panel, Pill, KV, Segmented } from '@/components/admin/ui';
import { getIdToken } from 'firebase/auth';
import { DEFAULT_ORG_DAILY_LIMIT } from '@/lib/orgAiLimit';
import { DEFAULT_WHY_PRICE, DEFAULT_OFFER_STACK, revealCopy, intakeAnswerLabel } from '@/lib/onboardingIntake';
import { GATED_FEATURES, pruneFeatureAccess } from '@/lib/gatedFeatures';
import { uploadVideo, deleteVideo, resolveStorageProvider, DEFAULT_STORAGE_PROVIDER, type StorageProvider } from '@/lib/uploadVideo';
import { storageHostOf, storageHostLabel } from '@/lib/storageHost';
import { extractVideoThumbnail, extractVideoThumbnailFromUrl } from '@/lib/videoThumbnail';
import { DEFAULT_PRIVACY_POLICY, DEFAULT_TERMS, DEFAULT_B2B_TERMS } from '@/lib/legalDefaults';
import {
  getSystemConfig, setSystemConfig,
  getAllUsers, countUsers, setUserRole, setUserTrainer,
  subscribeAdminConversations, getOrCreateConversation, subscribeMessages, sendMessage, markConversationRead, deleteConversation,
  getMembershipConfig, saveMembershipConfig,
  sendNotification, sendNotificationToAll, getNotificationConfig, saveNotificationConfig,
  getChannels, channelScopeFor, createChannel, updateChannel, deleteChannel, saveChannelOrder,
  getCoachingPlans, saveCoachingPlans, assignCoachingPlan, revokeCoachingPlan,
  getMembershipPlans, saveMembershipPlans,
  getExerciseVideos, saveExerciseVideo, deleteExerciseVideo, updateExerciseVideoThumbnail, updateExerciseVideoDetails,
  getExerciseTaxonomy, saveExerciseTaxonomy,
  assignNutritionPlan,
  getCoachingApplications, approveCoachingApplication, rejectCoachingApplication, deleteCoachingApplication,
  subscribeAllSupportTickets, subscribeSupportMessages, sendSupportMessage,
  setSupportTicketStatus, deleteSupportTicket, markSupportTicketRead,
  getProgressPhotos, getUserWorkouts,
  createGoal, getClientGoals, setGoalStatus, deleteGoal,
  getAllPrograms, getDeletedMockIds, clearChannelScope, setChannelMute, clearChannelMute } from '@/lib/firestore';
import { MOCK_PROGRAMS } from '@/lib/programs';
import { useSupportUpload, AttachButton, PendingAttachment, MessageAttachment } from '@/components/support/SupportAttachment';
import { useAuth } from '@/contexts/AuthContext';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import { Modal } from '@/components/ui/Modal';
import { SEQUENCES, SEQUENCE_DEFAULTS, sequenceToggles } from '@/lib/emailSequences';
import { planCleanup, cleanupFileProblem, type CleanupOp } from '@/lib/libraryCleanup';
import { TrainerApplicationsPanel } from '@/components/admin/TrainerApplicationsPanel';
import toast from 'react-hot-toast';
import type { Conversation, Message, MembershipConfig, MembershipPlan, NotificationConfig, Channel, ChannelKind, CoachingPlan, ExerciseVideo, NutritionPlan, CoachingApplication, LandingPageConfig, MedicalHistoryAnswers, ProgressPhoto, ClientGoal, GoalCategory, B2BLandingConfig, SupportTicket, SupportTicketStatus } from '@/types';
import { MAX_MEDIA_PER_POST } from '@/types';
import { DEFAULT_LANDING_CONFIG, DEFAULT_B2B_LANDING_CONFIG } from '@/lib/landingDefaults';
import { getPlanBillingPeriods, getYouTubeEmbedUrl } from '@/lib/utils';

const SUPPORT_STATUS_STYLES: Record<SupportTicketStatus, string> = {
  pending: 'bg-yellow-400/10 text-yellow-400',
  ongoing: 'bg-accent/10 text-accent',
  resolved: 'bg-success/10 text-success',
};

function SupportStatusPill({ status }: { status: SupportTicketStatus }) {
  return (
    <span className={`text-[10px] font-bold uppercase px-2 py-1 rounded-full whitespace-nowrap ${SUPPORT_STATUS_STYLES[status] ?? SUPPORT_STATUS_STYLES.pending}`}>
      {status}
    </span>
  );
}

type Tab = 'overview' | 'programs' | 'clients' | 'messages' | 'support' | 'community' | 'notifications' | 'membership' | 'coaching' | 'library' | 'analytics' | 'integrations' | 'leads' | 'emails' | 'errors' | 'settings' | 'restore' | 'funnel' | 'retention';

// Shared by both plan editors (CoachingPlan's Tool Access and
// MembershipPlan's Tool Access) — feature ids here must match what
// PaywallGate/useFeatureAccess check against on the gated pages
// themselves (community, quests, breathing pages; the PR wall
// within community; FastingWidget on the dashboard).
// Both gating lists come from ONE registry (src/lib/gatedFeatures.ts). They
// used to be two hand-written arrays that disagreed with each other and with
// the code doing the enforcing: Scan & Go, Coach Chat and Daily Tip were all
// checked server-side but had no per-plan checkbox, and since featureAccess
// is an allowlist, any plan that restricted anything locked those three with
// no way to grant them back.
const TOOL_ACCESS_OPTIONS = GATED_FEATURES;
const LOCKABLE_FEATURE_OPTIONS = GATED_FEATURES;

interface SecretStatusUI {
  key: string;
  configured: boolean;
  source: 'firestore' | 'env' | 'none';
  masked: string;
}

const SECRET_GROUPS: { title: string; service: string; keys: { key: string; label: string; placeholder: string }[] }[] = [
  {
    title: 'OpenAI', service: 'openai', keys: [
      { key: 'OPENAI_API_KEY', label: 'API Key', placeholder: 'sk-...' },
      { key: 'OPENAI_ADMIN_KEY', label: 'Admin Key (optional, read-only: shows AI spend on the Overview)', placeholder: 'sk-admin-...' },
    ],
  },
  {
    title: 'Stripe', service: 'stripe', keys: [
      { key: 'STRIPE_SECRET_KEY', label: 'Secret Key', placeholder: 'sk_live_...' },
      { key: 'STRIPE_WEBHOOK_SECRET', label: 'Webhook Signing Secret', placeholder: 'whsec_...' },
      { key: 'NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY', label: 'Publishable Key', placeholder: 'pk_live_...' },
    ],
  },
  {
    title: 'Cloudflare R2', service: 'r2', keys: [
      { key: 'R2_ACCOUNT_ID', label: 'Account ID', placeholder: 'a589823...' },
      { key: 'R2_ACCESS_KEY_ID', label: 'Access Key ID', placeholder: '' },
      { key: 'R2_SECRET_ACCESS_KEY', label: 'Secret Access Key', placeholder: '' },
      { key: 'R2_BUCKET_NAME', label: 'Bucket Name (public content)', placeholder: 'warfare-fitness-storage' },
      { key: 'R2_PUBLIC_URL', label: 'Public URL', placeholder: 'https://pub-xxxx.r2.dev' },
      { key: 'R2_BACKUP_BUCKET_NAME', label: 'Backup Bucket Name (must be PRIVATE, no public access)', placeholder: 'warfare-fitness-backups' },
      { key: 'R2_PRIVATE_BUCKET_NAME', label: 'Progress Photos Bucket Name (must be PRIVATE, no public access)', placeholder: 'warfare-fitness-private' },
    ],
  },
  {
    title: 'Push Notifications (VAPID)', service: 'vapid', keys: [
      { key: 'NEXT_PUBLIC_VAPID_PUBLIC_KEY', label: 'Public Key', placeholder: '' },
      { key: 'VAPID_PRIVATE_KEY', label: 'Private Key', placeholder: '' },
    ],
  },
  {
    title: 'Firebase Storage', service: 'firebase-storage', keys: [],
  },
  {
    title: 'Cloudflare Analytics', service: 'cloudflare-analytics', keys: [
      { key: 'CLOUDFLARE_API_TOKEN', label: 'API Token', placeholder: 'Create at dash.cloudflare.com/profile/api-tokens with "Zone Analytics: Read" permission' },
      { key: 'CLOUDFLARE_ZONE_ID', label: 'Zone ID', placeholder: 'Found on your domain\'s Overview page in Cloudflare, right sidebar' },
    ],
  },
  {
    title: 'Resend (Email)', service: 'resend', keys: [
      { key: 'RESEND_API_KEY', label: 'API Key', placeholder: 're_...' },
      { key: 'RESEND_FROM_EMAIL', label: 'From Address (used by both senders)', placeholder: 'Warfare Fitness <noreply@yourdomain.com>' },
    ],
  },
  {
    title: 'Apple Push (iPhone app)', service: 'apns', keys: [
      { key: 'APNS_KEY', label: 'Push key: paste the whole .p8 file text', placeholder: '-----BEGIN PRIVATE KEY----- …' },
      { key: 'APNS_KEY_ID', label: 'Key ID (10 characters, shown next to the key in Apple Developer)', placeholder: 'ABC123DEFG' },
      { key: 'APPLE_TEAM_ID', label: 'Team ID', placeholder: 'B6YL4XGD66' },
    ],
  },
  {
    title: 'Brevo (Email)', service: 'brevo', keys: [
      { key: 'BREVO_API_KEY', label: 'API Key (v3)', placeholder: 'xkeysib-...' },
    ],
  },
];

interface BulkFile {
  id: string;
  file: File;
  name: string;       // parsed and editable
  aliases: string;    // comma-separated, editable
  status: 'pending' | 'uploading' | 'done' | 'error';
  errorMsg?: string;
}

/** Parse an exercise name from a video filename.
 *  Handles patterns like: "050c7a09-45_degree_side_bend.mp4"
 *  and "d66c0b3d-45_Degree_Side_Bend_..._552_F.mp4"
 */
function parseExerciseName(filename: string): string {
  let name = filename;
  // Strip extension
  name = name.replace(/\.[^.]+$/, '');
  // Strip leading UUID prefix (8 hex chars + dash)
  name = name.replace(/^[0-9a-f]{8}-/i, '');
  // Replace underscores and hyphens with spaces
  name = name.replace(/[_-]+/g, ' ');
  // Remove trailing codes like "552 F", "552", standalone letters at end
  name = name.replace(/\s+\d+\s+[A-Z]\s*$/, '');
  name = name.replace(/\s+\d+\s*$/, '');
  // Remove ellipsis artifacts
  name = name.replace(/\.\.\./g, '').replace(/\s{2,}/g, ' ');
  // Title case
  name = name.trim().toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  return name;
}

const MUSCLE_CATEGORIES = [
  'Abs', 'Arms', 'Back', 'Biceps', 'Calves', 'Cardio', 'Chest',
  'Core', 'Full Body', 'Glutes', 'Hamstrings', 'Legs', 'Obliques',
  'Quadriceps', 'Shoulders', 'Triceps',
];

const EQUIPMENT_OPTIONS = [
  'Bodyweight', 'Barbell', 'Dumbbell', 'Cable', 'Machine',
  'Kettlebell', 'Resistance Band', 'Pull-up Bar', 'Bench', 'Mixed',
];

interface UserData {
  id: string;
  displayName?: string;
  email?: string;
  role?: string;
  trainerId?: string | null;
  banned?: boolean;
  channelMute?: { until?: { toMillis?: () => number } | null } | null;
  statsCache?: { totalWorkouts?: number; streak?: number };
  stats?: { totalWorkouts?: number };
  xp?: number;
  powerLevel?: number;
  activeProgram?: { programName?: string; completedWorkouts?: number; totalWorkouts?: number };
  createdAt?: unknown;
  lastLoginAt?: unknown;
  fitnessGoal?: string;
  experience?: string;
  trainingDays?: number;
  equipment?: string;
  limitations?: string;
  trainingFor?: string;
  occupation?: string;
  blocker?: string;
  priority?: string;
  sex?: string;
  age?: number;
  heightCm?: number;
  currentWeightKg?: number;
  medicalHistory?: MedicalHistoryAnswers;
}

interface AdminClientWorkout {
  id: string;
  duration?: number;
  totalWeightLifted?: number;
  exercises?: unknown[];
  completedAt: unknown;
}

function formatLastLogin(ts: unknown): string {
  const t = ts as { toDate?: () => Date } | undefined;
  const date = t?.toDate?.();
  if (!date) return 'Never';
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) +
    ' at ' + date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

/** 30 -> "30", 29.99 -> "29.99". Never rounds a price away. */
function formatMoney(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

export default function AdminPage() {
  return (
    <Suspense fallback={null}>
      <AdminPageInner />
    </Suspense>
  );
}

function AdminPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, profile, tenant } = useAuth();
  const [tab, setTab] = useState<Tab>(() => {
    const t = searchParams.get('tab');
    const valid: Tab[] = ['overview', 'programs', 'clients', 'messages', 'support', 'community', 'notifications', 'membership', 'coaching', 'library', 'analytics', 'integrations', 'leads', 'errors', 'settings', 'restore', 'funnel', 'emails', 'retention'];
    return (valid as string[]).includes(t ?? '') ? (t as Tab) : 'overview';
  });

  // ── Overview state ──────────────────────────────────────────────────────────
  const [users, setUsers] = useState<UserData[]>([]);
  const [config, setConfig] = useState<Record<string, unknown> | null>(null);
  const [programCount, setProgramCount] = useState(0);
  const [workoutsToday, setWorkoutsToday] = useState(0);
  const [overviewLoading, setOverviewLoading] = useState(true);

  // ── Clients state ──────────────────────────────────────────────────────────
  const [clientsLoading, setClientsLoading] = useState(false);
  const [banningUser, setBanningUser] = useState<string | null>(null);
  const [mutingUser, setMutingUser] = useState<string | null>(null);

  // ── Messages state ─────────────────────────────────────────────────────────
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [convsLoading, setConvsLoading] = useState(false);
  const [activeConv, setActiveConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [msgLoading, setMsgLoading] = useState(false);
  const [msgText, setMsgText] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // ── Support state ──────────────────────────────────────────────────────────
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [supportLoading, setSupportLoading] = useState(true);
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [supportMessages, setSupportMessages] = useState<Message[]>([]);
  const [supportMsgLoading, setSupportMsgLoading] = useState(false);
  const [supportMsgText, setSupportMsgText] = useState('');
  const [sendingSupport, setSendingSupport] = useState(false);
  const [supportFilter, setSupportFilter] = useState<SupportTicketStatus | 'all'>('all');
  const [supportFile, setSupportFile] = useState<File | null>(null);
  const [updatingTicket, setUpdatingTicket] = useState<string | null>(null);
  const supportEndRef = useRef<HTMLDivElement>(null);
  const { upload: uploadSupportFile, uploading: supportUploading, progress: supportProgress } = useSupportUpload();

  // Derived from the live list rather than stored, so a status change is
  // reflected in the open thread (and its composer) without a refetch.
  const activeTicket = supportTickets.find(t => t.id === activeTicketId) ?? null;

  // system/config is publicly readable. An old installer left the OpenAI key
  // in it (openAiKey) next to an empty stripeConfig; nothing reads either any
  // more — keys live encrypted in system/secrets. Remove them the first time
  // an admin opens the dashboard.
  useEffect(() => {
    if (profile?.role !== 'admin') return;
    const ref = fsDoc(db, 'system', 'config');
    fsGetDoc(ref).then((snap) => {
      const d = snap.data() ?? {};
      const legacy = ['openAiKey', 'openaiApiKey', 'stripeConfig'].filter((k) => k in d);
      if (legacy.length) return fsUpdateDoc(ref, Object.fromEntries(legacy.map((k) => [k, deleteField()])));
    }).catch(() => {});
  }, [profile?.role]);

  // Subscribed unconditionally rather than on tab entry: this is what powers
  // the unread count on the Support tab label, which has to be right before
  // the admin ever opens the tab.
  useEffect(() => {
    const unsub = subscribeAllSupportTickets((list) => {
      setSupportTickets(list);
      setSupportLoading(false);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!activeTicketId) { setSupportMessages([]); return; }
    setSupportMsgLoading(true);
    const unsub = subscribeSupportMessages(activeTicketId, (msgs) => {
      setSupportMessages(msgs);
      setSupportMsgLoading(false);
      setTimeout(() => supportEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    });
    return unsub;
  }, [activeTicketId]);

  function openTicket(t: SupportTicket) {
    setActiveTicketId(t.id);
    if (t.unreadByAdmin) markSupportTicketRead(t.id, true).catch(() => {});
  }

  async function handleSendSupport() {
    if (!activeTicket || !user || !profile) return;
    if (!supportMsgText.trim() && !supportFile) return;
    setSendingSupport(true);
    const text = supportMsgText.trim();
    const file = supportFile;
    setSupportMsgText('');
    setSupportFile(null);
    try {
      let attachment = null;
      if (file) {
        attachment = await uploadSupportFile(user, file);
        if (!attachment) { setSupportMsgText(text); setSupportFile(file); setSendingSupport(false); return; }
      }
      await sendSupportMessage(activeTicket.id, user.uid, profile.displayName || 'Support', text, true, attachment);
    } catch {
      toast.error('Failed to send');
      setSupportMsgText(text);
      setSupportFile(file);
    } finally {
      setSendingSupport(false);
    }
  }

  async function handleTicketStatus(t: SupportTicket, status: SupportTicketStatus) {
    if (!user) return;
    setUpdatingTicket(t.id);
    try {
      await setSupportTicketStatus(t.id, status, user.uid);
      toast.success(status === 'resolved' ? 'Marked resolved — the member can no longer reply' : `Marked ${status}`);
    } catch {
      toast.error('Could not update status');
    } finally {
      setUpdatingTicket(null);
    }
  }

  async function handleDeleteTicket(t: SupportTicket) {
    if (!confirm(`Delete this support request from ${t.userDisplayName}? The whole conversation goes with it and this cannot be undone.`)) return;
    setUpdatingTicket(t.id);
    try {
      await deleteSupportTicket(t.id);
      if (activeTicketId === t.id) setActiveTicketId(null);
      toast.success('Support request deleted');
    } catch {
      toast.error('Could not delete');
    } finally {
      setUpdatingTicket(null);
    }
  }

  const filteredTickets = supportFilter === 'all'
    ? supportTickets
    : supportTickets.filter(t => t.status === supportFilter);
  const unresolvedSupport = supportTickets.filter(t => t.unreadByAdmin && t.status !== 'resolved').length;

  // Live messages for whichever conversation the admin has open — a
  // client's incoming message now appears immediately instead of only on
  // the next manual reopen of the thread.
  useEffect(() => {
    if (!activeConv) { setMessages([]); return; }
    setMsgLoading(true);
    const unsub = subscribeMessages(activeConv.id, (msgs) => {
      setMessages(msgs);
      setMsgLoading(false);
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    });
    return unsub;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: re-run only when these keys change (see the effect above)
  }, [activeConv?.id]);

  // ── Settings state ─────────────────────────────────────────────────────────
  // Client list pagination. getAllUsers() still fetches everything (search and
  // CSV export both need the full set), but rendering thousands of cards at
  // once is what actually makes this page unusable — so the DOM is paged.
  const [clientsPerPage, setClientsPerPage] = useState(50);
  const [clientsPage, setClientsPage] = useState(1);
  // The Membership tab's Client Access list has its own paging. It rendered
  // every account at once — fine at eight, a wall at five hundred — and it
  // is a different task from the Clients tab (granting access, not looking
  // someone up), so it should not share that tab's page position.
  const [accessPerPage, setAccessPerPage] = useState(20);
  const [accessPage, setAccessPage] = useState(1);
  // Defaults to 'clients', so admin accounts are HIDDEN exactly as before.
  // They are reachable through the filter rather than absent from the panel
  // altogether — being unable to see them at all is what let an admin document
  // with no Auth account behind it sit unnoticed from June, but they should
  // not be sitting in the everyday list where a misclick can reach them.
  const [clientRoleFilter, setClientRoleFilter] = useState<'all' | 'clients' | 'admins'>('clients');
  // Seeded from ?q=, which the shell's search sets when you pick an account.
  // Landing on the tab with the person still to be found by eye would make the
  // search a pointer at a page rather than an answer.
  const [clientQuery, setClientQuery] = useState(() => searchParams.get('q') ?? '');
  // getAllUsers() is now bounded (see firestore.ts). These track how much of
  // the collection is actually loaded, so the page can say so honestly rather
  // than showing a count that silently means "the first 500".
  const USERS_PAGE = 500;
  const [totalUsers, setTotalUsers] = useState<number | null>(null);
  const [loadingMoreUsers, setLoadingMoreUsers] = useState(false);
  const [orgAiUsage, setOrgAiUsage] = useState<{ used: number; limit: number; byFeature: Record<string, number>; date: string } | null>(null);
  const [settingsForm, setSettingsForm] = useState({ appName: '', trainerName: '', trainerEmail: '', openaiModel: 'gpt-4o-mini', videoGreetingUrl: '', stripePublishableKey: '', logoUrl: '', faviconUrl: '', pwaInstallBannerEnabled: true, androidAppUrl: '', iosAppUrl: '', emailSequences: { ...SEQUENCE_DEFAULTS }, vapidPublicKey: '', barcodeScanDailyLimit: 20, foodAnalysisDailyLimit: 20, mealIdeasDailyLimit: 15, communityUploadsDailyLimit: 20, aiOrgDailyLimit: DEFAULT_ORG_DAILY_LIMIT, onboardingCopy: { whyPrice: '', offerStack: [] as { title: string; body: string }[] } });
  const [savingSettings, setSavingSettings] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingFavicon, setUploadingFavicon] = useState(false);
  const [uploadingGreetingVideo, setUploadingGreetingVideo] = useState(false);
  const [uploadingHeroImage, setUploadingHeroImage] = useState(false);
  const [uploadingDemoVideo, setUploadingDemoVideo] = useState(false);
  const [uploadingScreenshots, setUploadingScreenshots] = useState(false);
  const [uploadingTransformationPhotos, setUploadingTransformationPhotos] = useState(false);
  const [legalForm, setLegalForm] = useState({ privacyPolicyText: '', termsText: '', b2bTermsText: '' });
  const [savingLegal, setSavingLegal] = useState(false);
  const [runningBackup, setRunningBackup] = useState(false);
  const [lastBackupResult, setLastBackupResult] = useState<{ collections: number; sizeBytes: number; location: string } | null>(null);

  // ── Membership state ───────────────────────────────────────────────────────
  const [membership, setMembership] = useState<MembershipConfig>({
    enabled: false, fullLock: false, lockedFeatures: [], lockedProgramIds: [], trialDays: 0,
  });
  const [membershipLoading, setMembershipLoading] = useState(false);
  const [savingMembership, setSavingMembership] = useState(false);
  const [togglingMember, setTogglingMember] = useState<string | null>(null);
  // The member an admin is about to cancel; the confirm offers period-end or now.
  const [cancellingMember, setCancellingMember] = useState<UserData | null>(null);
  // One email from the admin to one member, from the row.
  const [emailingMember, setEmailingMember] = useState<UserData | null>(null);
  const [emailDraft, setEmailDraft] = useState({ subject: '', body: '' });
  const [sendingEmail, setSendingEmail] = useState(false);
  const [changingRole, setChangingRole] = useState<string | null>(null);
  const [assigningTrainer, setAssigningTrainer] = useState<string | null>(null);

  // ── Membership plans state (multiple, fully admin-editable pricing tiers) ──
  const [membershipPlans, setMembershipPlans] = useState<MembershipPlan[]>([]);
  const [savingMembershipPlans, setSavingMembershipPlans] = useState(false);
  const [showMembershipPlanForm, setShowMembershipPlanForm] = useState(false);
  const [editingMembershipPlan, setEditingMembershipPlan] = useState<MembershipPlan | null>(null);
  const [membershipPlanForm, setMembershipPlanForm] = useState<{ name: string; description: string; priceMonthly: string; price3mo: string; price6mo: string; price12mo: string; currency: string; features: string; active: boolean; featureAccess: string[] }>({ name: '', description: '', priceMonthly: '', price3mo: '', price6mo: '', price12mo: '', currency: 'USD', features: '', active: true, featureAccess: [] });

  // ── Analytics state (real visitor data pulled from Cloudflare's edge) ──────
  const [analytics, setAnalytics] = useState<{
    rangeDays: number;
    totals: { requests: number; pageViews: number; uniques: number; threats: number };
    daily: { date: string; requests: number; pageViews: number; uniques: number }[];
  } | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  // No "all time" option: Cloudflare's analytics retention doesn't reach
  // that far back (plan-dependent), and the year-wide query it required
  // timed out at the proxy and surfaced as an HTML error page to the admin.
  const [analyticsRange, setAnalyticsRange] = useState<'today' | 'yesterday' | '7d' | '14d' | '30d'>('30d');

  // ── Notifications state ────────────────────────────────────────────────────
  const DEFAULT_NOTIF_CONFIG: NotificationConfig = {
    rules: { missed_workout: false, streak_reminder: false, weekly_recap: false },
    aiMotivationEnabled: false,
    aiMotivationSchedule: 'daily',
  };
  const [notifConfig, setNotifConfig] = useState<NotificationConfig>(DEFAULT_NOTIF_CONFIG);
  const [notifLoading, setNotifLoading] = useState(false);
  const [savingNotifConfig, setSavingNotifConfig] = useState(false);
  const [manualNotif, setManualNotif] = useState({ title: '', body: '', target: 'all' as 'all' | string });
  const [sendingNotif, setSendingNotif] = useState(false);
  const [processingCron, setProcessingCron] = useState(false);

  // ── Coaching plans state ───────────────────────────────────────────────────
  const [coachingPlans, setCoachingPlans] = useState<CoachingPlan[]>([]);
  const [savingPlans, setSavingPlans] = useState(false);
  const [showPlanForm, setShowPlanForm] = useState(false);
  const [editingPlan, setEditingPlan] = useState<CoachingPlan | null>(null);
  const [planForm, setPlanForm] = useState<{ name: string; description: string; priceMonthly: string; currency: string; features: string; active: boolean; featureAccess: string[] }>({ name: '', description: '', priceMonthly: '', currency: 'USD', features: '', active: true, featureAccess: [] });
  const [assigningPlan, setAssigningPlan] = useState<string | null>(null);

  // ── Coaching applications state ────────────────────────────────────────────
  const [coachingApplications, setCoachingApplications] = useState<CoachingApplication[]>([]);
  // The coach picked for each pending application, by application id.
  const [appCoach, setAppCoach] = useState<Record<string, string>>({});
  const [loadingApplications, setLoadingApplications] = useState(false);
  const [deletingApp, setDeletingApp] = useState<string | null>(null);
  const [resettingTrial, setResettingTrial] = useState<string | null>(null);
  const [reviewingApp, setReviewingApp] = useState<string | null>(null);
  const [rejectingApp, setRejectingApp] = useState<CoachingApplication | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // ── Exercise library state ────────────────────────────────────────────────
  const [exerciseLibrary, setExerciseLibrary] = useState<ExerciseVideo[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [exSearchQuery, setExSearchQuery] = useState('');
  const [exCategoryFilter, setExCategoryFilter] = useState<string | null>(null);
  // Admin-manageable on top of the built-in defaults below — starts as the
  // defaults, then getExerciseTaxonomy() overwrites with the saved lists
  // once an admin has actually added/removed anything.
  const [muscleCategories, setMuscleCategories] = useState<string[]>(MUSCLE_CATEGORIES);
  const [equipmentOptions, setEquipmentOptions] = useState<string[]>(EQUIPMENT_OPTIONS);
  const [showCategoryManager, setShowCategoryManager] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [newEquipmentInput, setNewEquipmentInput] = useState('');
  const [savingTaxonomy, setSavingTaxonomy] = useState(false);
  const [showExForm, setShowExForm] = useState(false);
  const [editingEx, setEditingEx] = useState<ExerciseVideo | null>(null);
  const [exForm, setExForm] = useState({ name: '', aliases: '', muscleGroups: '', equipment: '' });
  const [exFile, setExFile] = useState<File | null>(null);
  const [exUploadProgress, setExUploadProgress] = useState(0);
  const [savingEx, setSavingEx] = useState(false);
  const [previewVideo, setPreviewVideo] = useState<string | null>(null);
  const [backfillRunning, setBackfillRunning] = useState(false);
  const [backfillProgress, setBackfillProgress] = useState({ done: 0, total: 0, failed: 0 });
  // Bulk upload
  const [bulkCategory, setBulkCategory] = useState('Abs');
  const [bulkEquipment, setBulkEquipment] = useState('Bodyweight');
  const [bulkFiles, setBulkFiles] = useState<BulkFile[]>([]);
  const [bulkUploading, setBulkUploading] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<Record<string, number>>({});
  const bulkDropRef = useRef<HTMLDivElement>(null);

  // ── Integrations / API keys state ─────────────────────────────────────────
  const [storageProvider, setStorageProvider] = useState<StorageProvider>(DEFAULT_STORAGE_PROVIDER);
  // PR Wall: hold new posts for review (on) or let them go live at once (off, the default).
  const [prWallReview, setPrWallReview] = useState(false);
  const [emailProvider, setEmailProvider] = useState<'resend' | 'brevo'>('resend');
  const [savingEmailProvider, setSavingEmailProvider] = useState(false);
  const [savingPrReview, setSavingPrReview] = useState(false);
  const [savingProvider, setSavingProvider] = useState(false);
  const [secretStatuses, setSecretStatuses] = useState<SecretStatusUI[]>([]);
  const [secretsLoading, setSecretsLoading] = useState(false);
  const [secretInputs, setSecretInputs] = useState<Record<string, string>>({});
  const [savingSecret, setSavingSecret] = useState<string | null>(null);
  const [testingService, setTestingService] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; message: string }>>({});

  // ── Nutrition plan (AI) state ─────────────────────────────────────────────
  const [nutritionModalUser, setNutritionModalUser] = useState<UserData | null>(null);
  const [profileDetailUser, setProfileDetailUser] = useState<UserData | null>(null);
  const [profileDetailPhotos, setProfileDetailPhotos] = useState<ProgressPhoto[]>([]);
  const profileDetailPhotoValues = useMemo(() => profileDetailPhotos.map((p) => p.photoUrl), [profileDetailPhotos]);
  const adminPhotoSrc = usePrivateMedia(profileDetailPhotoValues);
  const [profileDetailWorkouts, setProfileDetailWorkouts] = useState<AdminClientWorkout[]>([]);
  const [nutritionTrainerNotes, setNutritionTrainerNotes] = useState('');
  const [nutritionDraft, setNutritionDraft] = useState<Omit<NutritionPlan, 'assignedAt' | 'assignedBy'> | null>(null);
  const [generatingNutrition, setGeneratingNutrition] = useState(false);
  const [assigningNutrition, setAssigningNutrition] = useState(false);

  // ── Client goals state ──────────────────────────────────────────────────────
  const [goalModalUser, setGoalModalUser] = useState<UserData | null>(null);
  const [clientGoals, setClientGoals] = useState<ClientGoal[]>([]);
  const [loadingGoals, setLoadingGoals] = useState(false);
  const [goalForm, setGoalForm] = useState<{ title: string; description: string; category: GoalCategory; targetValue: string; currentValue: string; unit: string; targetDate: string; alsoMessage: boolean }>({
    title: '', description: '', category: 'strength', targetValue: '', currentValue: '', unit: '', targetDate: '', alsoMessage: true,
  });
  const [savingGoal, setSavingGoal] = useState(false);

  // ── Community channels state ───────────────────────────────────────────────
  const [channels, setChannels] = useState<Channel[]>([]);
  const [channelsLoading, setChannelsLoading] = useState(false);
  const [channelForm, setChannelForm] = useState({ name: '', description: '', emoji: '', photoUploadEnabled: true, videoUploadEnabled: false, maxMediaPerPost: 1, slowModeDays: 0 as 0|7|21|30, allowUserPosts: true, kind: 'chat' as ChannelKind });
  const [savingChannel, setSavingChannel] = useState(false);
  const [showChannelForm, setShowChannelForm] = useState(false);
  const [editingChannel, setEditingChannel] = useState<Channel | null>(null);

  // ── Landing page state ─────────────────────────────────────────────────────
  const [landingForm, setLandingForm] = useState<LandingPageConfig>(DEFAULT_LANDING_CONFIG);
  const [savingLanding, setSavingLanding] = useState(false);

  // ── B2B (/trainers) landing page state ─────────────────────────────────────
  const [b2bForm, setB2bForm] = useState<B2BLandingConfig>(DEFAULT_B2B_LANDING_CONFIG);
  const [savingB2b, setSavingB2b] = useState(false);
  const [uploadingB2bHero, setUploadingB2bHero] = useState(false);
  const [uploadingB2bVideo, setUploadingB2bVideo] = useState(false);

  // ── Initial load ────────────────────────────────────────────────────────────
  useEffect(() => {
    const trainerId = profile?.trainerId;
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);

    // Bounded read + a separate count aggregation: the stat card needs a
    // total, not every document.
    countUsers().then(setTotalUsers).catch(() => setTotalUsers(null));
    Promise.all([
      getAllUsers(USERS_PAGE).catch(() => [] as UserData[]),
      // A slow config read must not take the users, program count and
      // today's workouts down with it — Promise.all rejects as a unit.
      getSystemConfig().catch(() => null),
      // Mirrors /admin/programs' own counting logic: published Firestore
      // programs plus whichever built-in seed programs haven't been
      // hidden/deleted/promoted into a Firestore doc already (promoted ones
      // would otherwise be double-counted, once as a mock and once as its
      // own program doc). This card was previously hardcoded to always
      // read 0 via a stray `Promise.resolve([])` placeholder that was never
      // replaced with a real fetch.
      Promise.all([getAllPrograms().catch(() => []), getDeletedMockIds().catch(() => [])])
        .then(([published, deletedIds]) => {
          const publishedIds = new Set((published as { id: string }[]).map((p) => p.id));
          const deleted = new Set(deletedIds);
          const visibleMocks = MOCK_PROGRAMS.filter((p) => !publishedIds.has(p.id) && !deleted.has(p.id));
          return [...(published as unknown[]), ...visibleMocks];
        }),
      trainerId
        ? getDocs(query(collection(db, 'events'),
            where('trainerId', '==', trainerId),
            where('type', '==', 'WORKOUT_COMPLETED'),
            where('createdAt', '>=', Timestamp.fromDate(todayStart)),
            orderBy('createdAt', 'desc')
          )).then(s => s.size).catch(() => 0)
        : Promise.resolve(0),
    ]).then(([u, c, progs, wToday]) => {
      setUsers(u as UserData[]);
      setConfig(c);
      setProgramCount((progs as unknown[]).length);
      setWorkoutsToday(wToday as number);
      if (c) {
        const cfg = c as Record<string, string>;
        setSettingsForm({
          appName: cfg.appName || '',
          trainerName: cfg.trainerName || '',
          trainerEmail: cfg.trainerEmail || '',
          openaiModel: cfg.openaiModel || 'gpt-4o-mini',
          videoGreetingUrl: cfg.videoGreetingUrl || '',
          stripePublishableKey: cfg.stripePublishableKey || '',
          logoUrl: cfg.logoUrl || '',
          faviconUrl: cfg.faviconUrl || '',
          pwaInstallBannerEnabled: cfg.pwaInstallBannerEnabled !== false as unknown,
          androidAppUrl: cfg.androidAppUrl || '',
          iosAppUrl: cfg.iosAppUrl || '',
          emailSequences: sequenceToggles(cfg as { emailSequences?: Partial<typeof SEQUENCE_DEFAULTS> }),
          vapidPublicKey: cfg.vapidPublicKey || '',
          barcodeScanDailyLimit: Number(cfg.barcodeScanDailyLimit) || 20,
          foodAnalysisDailyLimit: Number(cfg.foodAnalysisDailyLimit) || 20,
          // Shows the EFFECTIVE ceiling: a stored 0 (or nothing) means the
          // default applies, so that is what the field should say.
          aiOrgDailyLimit: Number(cfg.aiOrgDailyLimit) || DEFAULT_ORG_DAILY_LIMIT,
          mealIdeasDailyLimit: Number(cfg.mealIdeasDailyLimit) || 15,
          communityUploadsDailyLimit: Number(cfg.communityUploadsDailyLimit) || 20,
          // Blank means "use the built-in copy"; only the admin's own words are stored.
          onboardingCopy: (() => {
            const oc = (c as { onboardingCopy?: { whyPrice?: unknown; offerStack?: unknown } }).onboardingCopy;
            return {
              whyPrice: typeof oc?.whyPrice === 'string' ? oc.whyPrice : '',
              offerStack: Array.isArray(oc?.offerStack)
                ? (oc.offerStack as { title?: unknown; body?: unknown }[]).map((r) => ({
                    title: typeof r?.title === 'string' ? r.title : '',
                    body: typeof r?.body === 'string' ? r.body : '',
                  }))
                : [],
            };
          })(),
        });
        setStorageProvider(resolveStorageProvider(cfg.storageProvider));
        setPrWallReview((cfg.prWallReview as unknown) === true);
        setEmailProvider(cfg.emailProvider === 'brevo' ? 'brevo' : 'resend');
        setLegalForm({
          privacyPolicyText: cfg.privacyPolicyText || DEFAULT_PRIVACY_POLICY,
          termsText: cfg.termsText || DEFAULT_TERMS,
          b2bTermsText: cfg.b2bTermsText || DEFAULT_B2B_TERMS,
        });
        const savedLanding = (c as { landingPage?: Partial<LandingPageConfig> }).landingPage;
        if (savedLanding) {
          setLandingForm({ ...DEFAULT_LANDING_CONFIG, ...savedLanding });
        }
        const savedB2b = (c as { b2bLandingPage?: Partial<B2BLandingConfig> }).b2bLandingPage;
        if (savedB2b) {
          setB2bForm({ ...DEFAULT_B2B_LANDING_CONFIG, ...savedB2b });
        }
      }
    }).catch(console.error).finally(() => setOverviewLoading(false));
  }, [profile?.trainerId]);

  // Load real Stripe/OpenAI/etc config status once on mount for the Overview card
  useEffect(() => {
    if (user) loadSecretStatuses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // Load this client's private progress photos + recent workout history
  // whenever the profile modal opens — previously this modal only showed
  // onboarding answers and the health screening, nothing about what the
  // client has actually been doing in training.
  useEffect(() => {
    if (!profileDetailUser) { setProfileDetailPhotos([]); setProfileDetailWorkouts([]); return; }
    getProgressPhotos(profileDetailUser.id).then(setProfileDetailPhotos).catch(() => setProfileDetailPhotos([]));
    getUserWorkouts(profileDetailUser.id, 10).then((w) => setProfileDetailWorkouts(w as AdminClientWorkout[])).catch(() => setProfileDetailWorkouts([]));
  }, [profileDetailUser]);

  // ── Tab loaders ─────────────────────────────────────────────────────────────
  useEffect(() => {
    if (tab === 'clients' && users.length === 0) loadUsers();
    if (tab === 'settings' && user) {
      getIdToken(user)
        .then((t) => fetch('/api/admin/ai-usage', { headers: { Authorization: `Bearer ${t}` } }))
        .then((r) => r.json())
        .then((d) => { if (!d?.error) setOrgAiUsage(d); })
        .catch(() => {});
    }
    if (tab === 'membership') { loadMembership(); loadCoachingPlans(); loadMembershipPlans(); }
    // The coach picker on each application needs the member list too.
    if (tab === 'coaching') { loadCoachingApplications(); if (users.length === 0) loadUsers(); }
    if (tab === 'notifications') loadNotifConfig();
    if (tab === 'community') loadChannels();
    if (tab === 'library' && exerciseLibrary.length === 0) loadExerciseLibrary();
    if (tab === 'integrations') loadSecretStatuses();
    if (tab === 'analytics') loadAnalytics(analyticsRange);
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadAnalytics(range: typeof analyticsRange = analyticsRange) {
    if (!user) return;
    setAnalyticsLoading(true);
    setAnalyticsError(null);
    try {
      const token = await getIdToken(user);
      const res = await fetch(`/api/admin/analytics?range=${range}`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Request failed (status ${res.status})`);
      setAnalytics(data);
    } catch (err) {
      setAnalyticsError(err instanceof Error ? err.message : String(err));
    } finally { setAnalyticsLoading(false); }
  }

  async function loadSecretStatuses() {
    if (!user) return;
    setSecretsLoading(true);
    try {
      const token = await getIdToken(user);
      const res = await fetch('/api/admin/secrets', { headers: { Authorization: `Bearer ${token}` } });
      const text = await res.text();
      let data: { secrets?: SecretStatusUI[]; error?: string };
      try { data = JSON.parse(text); }
      catch { throw new Error(`Server returned a non-JSON response (status ${res.status}). Check the server logs: pm2 logs warfare-fitness.`); }
      if (res.ok) setSecretStatuses(data.secrets ?? []);
      else throw new Error(data.error || `Request failed (status ${res.status})`);
    } catch (err) {
      toast.error(`Failed to load integration status: ${err instanceof Error ? err.message : String(err)}`, { duration: 8000 });
    } finally { setSecretsLoading(false); }
  }

  async function handleSaveSecret(key: string) {
    if (!user) return;
    const value = secretInputs[key] ?? '';
    setSavingSecret(key);
    try {
      const token = await getIdToken(user);
      const res = await fetch('/api/admin/secrets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ key, value }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Save failed');
      toast.success(`${key} saved`);
      setSecretInputs(prev => ({ ...prev, [key]: '' }));
      await loadSecretStatuses();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save key');
    } finally {
      setSavingSecret(null);
    }
  }

  async function handleTestService(service: string) {
    if (!user) return;
    setTestingService(service);
    try {
      const token = await getIdToken(user);
      const res = await fetch('/api/admin/secrets/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ service }),
      });
      const data = await res.json();
      setTestResults(prev => ({ ...prev, [service]: { ok: !!data.ok, message: data.message || data.error || 'Unknown error' } }));
    } catch {
      setTestResults(prev => ({ ...prev, [service]: { ok: false, message: 'Request failed' } }));
    } finally {
      setTestingService(null);
    }
  }

  async function handleTogglePrReview() {
    const next = !prWallReview;
    setSavingPrReview(true);
    try {
      await setSystemConfig({ prWallReview: next });
      setPrWallReview(next);
      toast.success(next ? 'New PRs now wait for your review' : 'New PRs now go live at once');
    } catch { toast.error('Failed to save'); }
    finally { setSavingPrReview(false); }
  }

  async function handleSaveEmailProvider(provider: 'resend' | 'brevo') {
    setSavingEmailProvider(true);
    try {
      await setSystemConfig({ emailProvider: provider });
      setEmailProvider(provider);
      toast.success(`Emails now send through ${provider === 'brevo' ? 'Brevo' : 'Resend'}`);
    } catch { toast.error('Failed to save email provider'); }
    finally { setSavingEmailProvider(false); }
  }

  async function handleSaveStorageProvider(provider: StorageProvider) {
    setSavingProvider(true);
    try {
      await setSystemConfig({ storageProvider: provider });
      setStorageProvider(provider);
      toast.success(`Storage provider set to ${provider === 'r2' ? 'Cloudflare R2' : 'Firebase Storage'}`);
    } catch { toast.error('Failed to save storage provider'); }
    finally { setSavingProvider(false); }
  }

  async function loadUsers() {
    setClientsLoading(true);
    try {
      setUsers(await getAllUsers(USERS_PAGE) as UserData[]);
      // Aggregation query: one read, not one per user.
      countUsers().then(setTotalUsers).catch(() => setTotalUsers(null));
    }
    catch { toast.error('Failed to load users'); }
    finally { setClientsLoading(false); }
  }

  async function loadMoreUsers() {
    const last = users[users.length - 1];
    if (!last) return;
    setLoadingMoreUsers(true);
    try {
      const next = await getAllUsers(USERS_PAGE, last.id) as UserData[];
      // Append rather than replace, and de-dupe by id so a page boundary that
      // shifts between requests cannot show anyone twice.
      setUsers((prev) => {
        const seen = new Set(prev.map((u) => u.id));
        return [...prev, ...next.filter((u) => !seen.has(u.id))];
      });
    } catch { toast.error('Failed to load more clients'); }
    finally { setLoadingMoreUsers(false); }
  }

  // Live — a client starting or replying to a "Message Support" thread now
  // shows up here immediately. This used to be a one-time fetch gated on
  // "tab === messages && conversations.length === 0", so a new conversation
  // created after the admin had already visited the tab once (leaving
  // conversations at []) never appeared until the tab was left and reopened.
  useEffect(() => {
    if (!user) return;
    setConvsLoading(true);
    const unsub = subscribeAdminConversations(user.uid, (convs) => {
      setConversations(convs);
      setConvsLoading(false);
    });
    return unsub;
  }, [user]);

  // The header's Messages icon links straight to /admin?tab=messages, which
  // previously always landed on the conversation LIST, not the actual
  // thread — the admin had to click again to see the message that made the
  // icon appear in the first place, which read as "this just took me to
  // the dashboard" instead of into messages. Auto-opens the most recently
  // active unread conversation the first time this tab loads with unread
  // messages waiting, same as tapping it manually would. Guarded by a ref
  // (not state) so it fires at most once per mount — an admin deliberately
  // going Back to the list (setActiveConv(null)) must stay on the list even
  // if `conversations` hasn't changed since, not get bounced straight back
  // into the thread.
  const autoOpenedUnreadRef = useRef(false);
  useEffect(() => {
    if (autoOpenedUnreadRef.current || tab !== 'messages' || activeConv || conversations.length === 0) return;
    const firstUnread = conversations.find((c) => c.unreadByAdmin);
    if (firstUnread) {
      autoOpenedUnreadRef.current = true;
      openConversation(firstUnread);
    }
  }, [tab, activeConv, conversations]);

  async function openConversation(conv: Conversation) {
    setActiveConv(conv);
    if (conv.unreadByAdmin) markConversationRead(conv.id, true).catch(() => {});
  }

  async function startConversation(u: UserData) {
    if (!user || !profile) return;
    try {
      const convId = await getOrCreateConversation(user.uid, u.id, u.displayName || 'User', u.email || '');
      const conv: Conversation = {
        id: convId, adminId: user.uid, userId: u.id,
        userDisplayName: u.displayName || 'User', userEmail: u.email || '',
        lastMessage: '', lastMessageAt: null, createdAt: null,
        unreadByUser: false, unreadByAdmin: false,
      };
      setTab('messages');
      setConversations(prev => prev.find(c => c.id === convId) ? prev : [conv, ...prev]);
      await openConversation(conv);
    } catch { toast.error('Failed to open conversation'); }
  }

  async function handleSendMessage() {
    if (!activeConv || !msgText.trim() || !user || !profile) return;
    setSendingMsg(true);
    const text = msgText.trim();
    setMsgText('');
    try {
      await sendMessage(activeConv.id, user.uid, profile.displayName, text, true);
      setConversations(prev => prev.map(c => c.id === activeConv.id ? { ...c, lastMessage: text, unreadByUser: true } : c));
    } catch { toast.error('Failed to send message'); setMsgText(text); }
    finally { setSendingMsg(false); }
  }

  async function handleBanToggle(u: UserData) {
    if (!u.banned && !confirm(`Ban ${u.displayName}? Their account will be disabled — they won't be able to sign in at all.`)) return;
    setBanningUser(u.id);
    try {
      if (!user) throw new Error('Not signed in');
      const token = await getIdToken(user);
      const res = await fetch('/api/admin/ban-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ userId: u.id, action: u.banned ? 'unban' : 'ban' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update user');
      toast.success(u.banned ? `${u.displayName} unbanned` : `${u.displayName} banned — account disabled`);
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update user');
    } finally { setBanningUser(null); }
  }

  function muteActive(u: UserData): boolean {
    const m = u.channelMute;
    if (!m) return false;
    const until = m.until?.toMillis?.();
    return until === undefined || until === null || until > Date.now();
  }

  // Mute, not ban. A muted member keeps their account and their access,
  // still reads the channels, still likes — they just cannot post or reply
  // until it lifts. Enforced in firestore.rules, not only hidden in the UI.
  async function handleMuteToggle(u: UserData) {
    setMutingUser(u.id);
    try {
      if (muteActive(u)) {
        await clearChannelMute(u.id);
        toast.success(`${u.displayName} can post again`);
      } else {
        const answer = window.prompt(
          `Mute ${u.displayName} in the community channels for how many days?\nLeave blank to mute until you unmute them.`,
          '7',
        );
        if (answer === null) return;
        const days = answer.trim() === '' ? null : Math.max(1, Math.floor(Number(answer)));
        if (days !== null && !Number.isFinite(days)) { toast.error('Enter a number of days, or leave it blank'); return; }
        await setChannelMute(u.id, days);
        toast.success(days === null ? `${u.displayName} muted until you unmute them` : `${u.displayName} muted for ${days} day${days === 1 ? '' : 's'}`);
      }
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update mute');
    } finally { setMutingUser(null); }
  }

  async function handleDeleteUser(u: UserData) {
    if (!confirm(`Permanently delete ${u.displayName || u.email}? This removes their account and every workout, meal, message, and photo they've logged. This cannot be undone.`)) return;
    if (!user) return;
    try {
      const token = await getIdToken(user);
      const res = await fetch('/api/admin/delete-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ userId: u.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete user');
      toast.success(`${u.displayName || 'User'} and all their data deleted`);
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete user');
    }
  }

  function openNutritionModal(u: UserData) {
    setNutritionModalUser(u);
    setNutritionDraft(null);
    setNutritionTrainerNotes('');
  }

  async function openGoalModal(u: UserData) {
    setGoalModalUser(u);
    setGoalForm({ title: '', description: '', category: 'strength', targetValue: '', currentValue: '', unit: '', targetDate: '', alsoMessage: true });
    setLoadingGoals(true);
    try { setClientGoals(await getClientGoals(u.id)); } catch { /* noop */ }
    finally { setLoadingGoals(false); }
  }

  async function handleCreateGoal() {
    if (!user || !profile || !goalModalUser || !goalForm.title.trim()) return;
    setSavingGoal(true);
    try {
      await createGoal({
        userId: goalModalUser.id,
        title: goalForm.title.trim(),
        ...(goalForm.description.trim() ? { description: goalForm.description.trim() } : {}),
        category: goalForm.category,
        ...(goalForm.targetValue ? { targetValue: parseFloat(goalForm.targetValue) } : {}),
        ...(goalForm.currentValue ? { currentValue: parseFloat(goalForm.currentValue) } : {}),
        ...(goalForm.unit.trim() ? { unit: goalForm.unit.trim() } : {}),
        ...(goalForm.targetDate ? { targetDate: goalForm.targetDate } : {}),
        createdBy: user.uid,
      });

      // Notification always fires — it's the primary, low-friction way a
      // client finds out a goal was set. The coach message is optional
      // (checked by default) since it also opens a real conversation
      // thread they can reply in, not just a one-way alert.
      await sendNotification({
        userId: goalModalUser.id,
        title: 'New goal set for you',
        body: goalForm.targetValue
          ? `${goalForm.title} — target: ${goalForm.targetValue}${goalForm.unit ? ` ${goalForm.unit}` : ''}`
          : goalForm.title,
        type: 'goal_assigned',
        actionUrl: '/goals',
        actionLabel: 'View Goal',
      });

      if (goalForm.alsoMessage) {
        const convId = await getOrCreateConversation(user.uid, goalModalUser.id, goalModalUser.displayName || 'User', goalModalUser.email || '');
        const messageBody = `🎯 New goal: ${goalForm.title}${goalForm.targetValue ? ` — target ${goalForm.targetValue}${goalForm.unit ? ` ${goalForm.unit}` : ''}` : ''}${goalForm.targetDate ? ` by ${new Date(goalForm.targetDate).toLocaleDateString()}` : ''}${goalForm.description.trim() ? `\n\n${goalForm.description.trim()}` : ''}`;
        await sendMessage(convId, user.uid, profile.displayName, messageBody, true);
      }

      toast.success(`Goal set for ${goalModalUser.displayName || 'client'}`);
      setGoalForm({ title: '', description: '', category: 'strength', targetValue: '', currentValue: '', unit: '', targetDate: '', alsoMessage: true });
      setClientGoals(await getClientGoals(goalModalUser.id));
    } catch {
      toast.error('Failed to set goal');
    } finally {
      setSavingGoal(false);
    }
  }

  async function handleGoalStatusChange(goal: ClientGoal, status: ClientGoal['status']) {
    try {
      await setGoalStatus(goal.id, status);
      setClientGoals(prev => prev.map(g => g.id === goal.id ? { ...g, status } : g));
    } catch { toast.error('Failed to update goal'); }
  }

  async function handleDeleteGoal(goal: ClientGoal) {
    if (!confirm(`Delete the goal "${goal.title}"?`)) return;
    try {
      await deleteGoal(goal.id);
      setClientGoals(prev => prev.filter(g => g.id !== goal.id));
      toast.success('Goal deleted');
    } catch { toast.error('Failed to delete goal'); }
  }

  async function handleGenerateNutrition() {
    if (!user || !nutritionModalUser) return;
    setGeneratingNutrition(true);
    try {
      const token = await getIdToken(user);
      const res = await fetch('/api/admin/nutrition-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ userId: nutritionModalUser.id, trainerNotes: nutritionTrainerNotes.trim() }),
      });
      const text = await res.text();
      let data: { plan?: typeof nutritionDraft; error?: string };
      try { data = JSON.parse(text); }
      catch { throw new Error(`Server returned a non-JSON response (status ${res.status}). Check the server logs: pm2 logs warfare-fitness.`); }
      if (!res.ok) throw new Error(data.error || `Generation failed (status ${res.status})`);
      setNutritionDraft(data.plan ?? null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate plan', { duration: 8000 });
    } finally {
      setGeneratingNutrition(false);
    }
  }

  async function handleAssignNutrition() {
    if (!user || !nutritionModalUser || !nutritionDraft) return;
    setAssigningNutrition(true);
    try {
      await assignNutritionPlan(nutritionModalUser.id, { ...nutritionDraft, assignedBy: user.uid });
      // Same courtesy a new goal gets: a message in their coach thread, so
      // it is a conversation they can reply to and not only a one-way alert.
      // Best-effort — the plan and its notification are already saved.
      try {
        const convId = await getOrCreateConversation(user.uid, nutritionModalUser.id, nutritionModalUser.displayName || 'User', nutritionModalUser.email || '');
        const summary = `🥗 Your nutrition plan is set: ${nutritionDraft.calories} kcal a day, ${nutritionDraft.protein}g protein, ${nutritionDraft.carbs}g carbs, ${nutritionDraft.fat}g fat.${nutritionDraft.coachNotes?.trim() ? `\n\n${nutritionDraft.coachNotes.trim()}` : ''}\n\nIt's on your Nutrition tab, with the meals.`;
        await sendMessage(convId, user.uid, profile?.displayName ?? 'Coach', summary, true);
      } catch { /* the plan is assigned either way */ }
      toast.success(`Nutrition plan assigned to ${nutritionModalUser.displayName || 'client'}`);
      setNutritionModalUser(null);
      setNutritionDraft(null);
    } catch {
      toast.error('Failed to assign plan');
    } finally {
      setAssigningNutrition(false);
    }
  }

  async function loadMembership() {
    setMembershipLoading(true);
    try {
      const cfg = await getMembershipConfig();
      if (cfg) setMembership(cfg);
    } catch { /* use defaults */ }
    finally { setMembershipLoading(false); }
  }

  /**
   * Purges the cached public pages after a pricing or trial change.
   *
   * /programs and /programs/[slug] are statically rendered on a one-hour
   * revalidate window and they now print the LIVE trial terms — "$1.00 for 7
   * days, then from $19.00/mo". Without this, switching Paid Trial on (or
   * changing a price) left those pages advertising the old terms for up to an
   * hour, to cold search traffic, which is precisely the false-advertising
   * problem stating the real terms was meant to solve.
   *
   * Fire-and-forget, same as the programs tab's copy: a stale page for an hour
   * is a small problem, a save that appears to fail because a cache purge
   * failed is a worse one.
   */
  async function revalidatePublicPages() {
    try {
      if (!user) return;
      const token = await getIdToken(user);
      await fetch('/api/admin/revalidate-programs', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch { /* the 1h window is the fallback */ }
  }

  async function handleSaveMembership() {
    setSavingMembership(true);
    try {
      await saveMembershipConfig(membership);
      void revalidatePublicPages();
      toast.success('Membership settings saved');
    } catch { toast.error('Failed to save membership settings'); }
    finally { setSavingMembership(false); }
  }

  async function loadCoachingPlans() {
    try { setCoachingPlans(await getCoachingPlans()); } catch { /* noop */ }
  }

  async function handleSavePlan() {
    const price = parseFloat(planForm.priceMonthly);
    if (!planForm.name.trim() || isNaN(price) || price <= 0) {
      toast.error('Name and a valid price are required'); return;
    }
    setSavingPlans(true);
    try {
      const plan: CoachingPlan = {
        id: editingPlan?.id ?? `plan_${Date.now()}`,
        name: planForm.name.trim(),
        description: planForm.description.trim(),
        priceMonthly: price,
        currency: planForm.currency,
        features: planForm.features.split('\n').map(f => f.trim()).filter(Boolean),
        active: planForm.active,
        featureAccess: planForm.featureAccess,
      };
      const updated = editingPlan
        ? coachingPlans.map(p => p.id === plan.id ? plan : p)
        : [...coachingPlans, plan];
      await saveCoachingPlans(updated);
      setCoachingPlans(updated);
      setShowPlanForm(false);
      setEditingPlan(null);
      setPlanForm({ name: '', description: '', priceMonthly: '', currency: 'USD', features: '', active: true, featureAccess: [] });
      toast.success(editingPlan ? 'Plan updated' : 'Plan created');
    } catch { toast.error('Failed to save plan'); }
    finally { setSavingPlans(false); }
  }

  async function handleDeletePlan(plan: CoachingPlan) {
    if (!confirm(`Delete the "${plan.name}" plan? This cannot be undone.`)) return;
    try {
      const updated = coachingPlans.filter(p => p.id !== plan.id);
      await saveCoachingPlans(updated);
      setCoachingPlans(updated);
      toast.success('Plan deleted');
    } catch { toast.error('Failed to delete plan'); }
  }

  function startEditPlan(plan: CoachingPlan) {
    setEditingPlan(plan);
    setPlanForm({
      name: plan.name,
      description: plan.description,
      priceMonthly: String(plan.priceMonthly),
      currency: plan.currency,
      features: plan.features.join('\n'),
      active: plan.active,
      featureAccess: pruneFeatureAccess(plan.featureAccess),
    });
    setShowPlanForm(true);
  }

  function renderCoachingPlanForm() {
    return (
      <>
                  <p className="text-sm font-bold text-white">{editingPlan ? 'Edit Plan' : 'New Coaching Plan'}</p>
                  <div>
                    <label className="text-xs text-text-secondary mb-1 block">Plan Name</label>
                    <input
                      value={planForm.name}
                      onChange={e => setPlanForm(f => ({ ...f, name: e.target.value }))}
                      placeholder="e.g. 1:1 Personal Coaching"
                      className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-text-secondary mb-1 block">Description</label>
                    <textarea
                      value={planForm.description}
                      onChange={e => setPlanForm(f => ({ ...f, description: e.target.value }))}
                      placeholder="What clients get with this plan…"
                      rows={2}
                      className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50 resize-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs text-text-secondary mb-1 block">Price / Month</label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary text-sm">$</span>
                        <input
                          type="number" min="0" step="0.01"
                          value={planForm.priceMonthly}
                          onChange={e => setPlanForm(f => ({ ...f, priceMonthly: e.target.value }))}
                          placeholder="99.00"
                          className="w-full bg-surface border border-white/10 rounded-xl pl-7 pr-4 py-2.5 text-sm text-white focus:outline-none focus:border-accent/50"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-xs text-text-secondary mb-1 block">Currency</label>
                      <select
                        value={planForm.currency}
                        onChange={e => setPlanForm(f => ({ ...f, currency: e.target.value }))}
                        className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-accent/50"
                      >
                        <option value="USD">USD</option>
                        <option value="EUR">EUR</option>
                        <option value="GBP">GBP</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs text-text-secondary mb-1 block">Features (one per line)</label>
                    <textarea
                      value={planForm.features}
                      onChange={e => setPlanForm(f => ({ ...f, features: e.target.value }))}
                      placeholder={"Weekly check-in calls\nPersonalised training plan\nDirect messaging with coach"}
                      rows={4}
                      className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50 resize-none font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-text-secondary mb-1 block">Tool Access</label>
                    <p className="text-xs text-text-tertiary mb-2">
                      Leave all unchecked to grant every feature (default). Check specific ones to restrict this plan to only those.
                    </p>
                    <div className="space-y-1.5">
                      {TOOL_ACCESS_OPTIONS.map(({ id, label }) => (
                        <label key={id} className="flex items-center gap-2.5 py-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={planForm.featureAccess.includes(id)}
                            onChange={() => togglePlanFeatureAccess(id)}
                            className="w-4 h-4 accent-accent"
                          />
                          <span className="text-sm text-white">{label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-white">Active</p>
                      <p className="text-xs text-text-secondary">Visible to clients for purchase</p>
                    </div>
                    <button
                      onClick={() => setPlanForm(f => ({ ...f, active: !f.active }))}
                      className={`w-11 h-6 rounded-full transition-colors relative ${planForm.active ? 'bg-accent' : 'bg-surface-elevated'}`}
                    >
                      <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${planForm.active ? 'left-6' : 'left-1'}`} />
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="ghost" fullWidth onClick={() => { setShowPlanForm(false); setEditingPlan(null); }}>Cancel</Button>
                    <Button fullWidth loading={savingPlans} disabled={!planForm.name.trim() || !planForm.priceMonthly} onClick={handleSavePlan}>
                      {editingPlan ? 'Save' : 'Create'}
                    </Button>
                  </div>
      </>
    );
  }


  function togglePlanFeatureAccess(id: string) {
    setPlanForm(f => ({
      ...f,
      featureAccess: f.featureAccess.includes(id) ? f.featureAccess.filter(x => x !== id) : [...f.featureAccess, id],
    }));
  }

  async function loadMembershipPlans() {
    try { setMembershipPlans(await getMembershipPlans()); } catch { /* noop */ }
  }

  async function handleSaveMembershipPlan() {
    const priceMonthly = parseFloat(membershipPlanForm.priceMonthly);
    const price3mo = parseFloat(membershipPlanForm.price3mo);
    const price6mo = parseFloat(membershipPlanForm.price6mo);
    const price12mo = parseFloat(membershipPlanForm.price12mo);
    const hasAnyPrice = [priceMonthly, price3mo, price6mo, price12mo].some(p => !isNaN(p) && p > 0);
    if (!membershipPlanForm.name.trim() || !hasAnyPrice) {
      toast.error('Name and at least one billing-term price are required'); return;
    }
    setSavingMembershipPlans(true);
    try {
      const plan: MembershipPlan = {
        id: editingMembershipPlan?.id ?? `mplan_${Date.now()}`,
        name: membershipPlanForm.name.trim(),
        description: membershipPlanForm.description.trim(),
        ...(!isNaN(priceMonthly) && priceMonthly > 0 ? { priceMonthly } : {}),
        ...(!isNaN(price3mo) && price3mo > 0 ? { price3mo } : {}),
        ...(!isNaN(price6mo) && price6mo > 0 ? { price6mo } : {}),
        ...(!isNaN(price12mo) && price12mo > 0 ? { price12mo } : {}),
        currency: membershipPlanForm.currency,
        features: membershipPlanForm.features.split('\n').map(f => f.trim()).filter(Boolean),
        active: membershipPlanForm.active,
        featureAccess: membershipPlanForm.featureAccess,
        // Was dropped entirely on every edit (rebuilt object never carried
        // it forward), silently un-featuring a plan the moment its price or
        // description was next touched.
        mostPopular: editingMembershipPlan?.mostPopular ?? false,
      };
      const updated = editingMembershipPlan
        ? membershipPlans.map(p => p.id === plan.id ? plan : p)
        : [...membershipPlans, plan];
      await saveMembershipPlans(updated);
      setMembershipPlans(updated);
      void revalidatePublicPages();
      setShowMembershipPlanForm(false);
      setEditingMembershipPlan(null);
      setMembershipPlanForm({ name: '', description: '', priceMonthly: '', price3mo: '', price6mo: '', price12mo: '', currency: 'USD', features: '', active: true, featureAccess: [] });
      toast.success(editingMembershipPlan ? 'Plan updated' : 'Plan created');
    } catch { toast.error('Failed to save plan'); }
    finally { setSavingMembershipPlans(false); }
  }

  // At most one plan is "Most Popular" — setting it on one clears it from
  // every other plan, rather than the admin having to manually un-check the
  // old one first (which they might just forget to do, leaving two plans
  // both badged, or leaving mostPopular:true stuck on a plan they meant to
  // demote once they moved the badge elsewhere).
  async function handleSetMostPopular(planId: string) {
    try {
      const updated = membershipPlans.map(p => ({ ...p, mostPopular: p.id === planId }));
      await saveMembershipPlans(updated);
      setMembershipPlans(updated);
      void revalidatePublicPages();
    } catch { toast.error('Failed to update Most Popular plan'); }
  }

  async function handleDeleteMembershipPlan(plan: MembershipPlan) {
    if (!confirm(`Delete the "${plan.name}" plan? This cannot be undone.`)) return;
    try {
      const updated = membershipPlans.filter(p => p.id !== plan.id);
      await saveMembershipPlans(updated);
      setMembershipPlans(updated);
      void revalidatePublicPages();
      toast.success('Plan deleted');
    } catch { toast.error('Failed to delete plan'); }
  }

  function startEditMembershipPlan(plan: MembershipPlan) {
    setEditingMembershipPlan(plan);
    setMembershipPlanForm({
      name: plan.name,
      description: plan.description,
      priceMonthly: plan.priceMonthly ? String(plan.priceMonthly) : '',
      price3mo: plan.price3mo ? String(plan.price3mo) : '',
      price6mo: plan.price6mo ? String(plan.price6mo) : '',
      price12mo: plan.price12mo ? String(plan.price12mo) : '',
      currency: plan.currency,
      features: plan.features.join('\n'),
      active: plan.active,
      featureAccess: pruneFeatureAccess(plan.featureAccess),
    });
    setShowMembershipPlanForm(true);
  }

  function renderMembershipPlanForm() {
    return (
      <>
                  <p className="text-sm font-bold text-white">{editingMembershipPlan ? 'Edit Plan' : 'New Membership Plan'}</p>
                  <div>
                    <label className="text-xs text-text-secondary mb-1 block">Plan Name</label>
                    <input
                      value={membershipPlanForm.name}
                      onChange={e => setMembershipPlanForm(f => ({ ...f, name: e.target.value }))}
                      placeholder="e.g. Conquer"
                      className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-text-secondary mb-1 block">Description</label>
                    <textarea
                      value={membershipPlanForm.description}
                      onChange={e => setMembershipPlanForm(f => ({ ...f, description: e.target.value }))}
                      placeholder="What members get with this plan…"
                      rows={2}
                      className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50 resize-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs text-text-secondary mb-1 block">Price / Month (optional)</label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary text-sm">$</span>
                        <input
                          type="number" min="0" step="0.01"
                          value={membershipPlanForm.priceMonthly}
                          onChange={e => setMembershipPlanForm(f => ({ ...f, priceMonthly: e.target.value }))}
                          placeholder="49.00"
                          className="w-full bg-surface border border-white/10 rounded-xl pl-7 pr-4 py-2.5 text-sm text-white focus:outline-none focus:border-accent/50"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-xs text-text-secondary mb-1 block">Currency</label>
                      <select
                        value={membershipPlanForm.currency}
                        onChange={e => setMembershipPlanForm(f => ({ ...f, currency: e.target.value }))}
                        className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-accent/50"
                      >
                        <option value="USD">USD</option>
                        <option value="EUR">EUR</option>
                        <option value="GBP">GBP</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs text-text-secondary mb-1 block">Longer Terms (optional — leave blank to not offer that term)</label>
                    <p className="text-[11px] text-text-tertiary mb-2">Total price for the whole term, not per month — e.g. $250 for 6 months billed once every 6 months.</p>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary text-sm">$</span>
                        <input
                          type="number" min="0" step="0.01"
                          value={membershipPlanForm.price3mo}
                          onChange={e => setMembershipPlanForm(f => ({ ...f, price3mo: e.target.value }))}
                          placeholder="3 months"
                          className="w-full bg-surface border border-white/10 rounded-xl pl-7 pr-2 py-2.5 text-sm text-white focus:outline-none focus:border-accent/50"
                        />
                      </div>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary text-sm">$</span>
                        <input
                          type="number" min="0" step="0.01"
                          value={membershipPlanForm.price6mo}
                          onChange={e => setMembershipPlanForm(f => ({ ...f, price6mo: e.target.value }))}
                          placeholder="6 months"
                          className="w-full bg-surface border border-white/10 rounded-xl pl-7 pr-2 py-2.5 text-sm text-white focus:outline-none focus:border-accent/50"
                        />
                      </div>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary text-sm">$</span>
                        <input
                          type="number" min="0" step="0.01"
                          value={membershipPlanForm.price12mo}
                          onChange={e => setMembershipPlanForm(f => ({ ...f, price12mo: e.target.value }))}
                          placeholder="12 months"
                          className="w-full bg-surface border border-white/10 rounded-xl pl-7 pr-2 py-2.5 text-sm text-white focus:outline-none focus:border-accent/50"
                        />
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs text-text-secondary mb-1 block">Features (one per line, shown on the pricing card)</label>
                    <textarea
                      value={membershipPlanForm.features}
                      onChange={e => setMembershipPlanForm(f => ({ ...f, features: e.target.value }))}
                      placeholder={"Full access to all training programs\nAI food analyzer\nCommunity & PR wall access"}
                      rows={4}
                      className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50 resize-none font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-text-secondary mb-1 block">Tool Access</label>
                    <p className="text-xs text-text-tertiary mb-2">
                      Leave all unchecked to grant every feature (default). Check specific ones to restrict this plan to only those.
                    </p>
                    <div className="space-y-1.5">
                      {TOOL_ACCESS_OPTIONS.map(({ id, label }) => (
                        <label key={id} className="flex items-center gap-2.5 py-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={membershipPlanForm.featureAccess.includes(id)}
                            onChange={() => toggleMembershipPlanFeatureAccess(id)}
                            className="w-4 h-4 accent-accent"
                          />
                          <span className="text-sm text-white">{label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-white">Active</p>
                      <p className="text-xs text-text-secondary">Visible to non-members for purchase</p>
                    </div>
                    <button
                      onClick={() => setMembershipPlanForm(f => ({ ...f, active: !f.active }))}
                      className={`w-11 h-6 rounded-full transition-colors relative ${membershipPlanForm.active ? 'bg-accent' : 'bg-surface-elevated'}`}
                    >
                      <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${membershipPlanForm.active ? 'left-6' : 'left-1'}`} />
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="ghost" fullWidth onClick={() => { setShowMembershipPlanForm(false); setEditingMembershipPlan(null); }}>Cancel</Button>
                    <Button
                      fullWidth
                      loading={savingMembershipPlans}
                      disabled={!membershipPlanForm.name.trim() || ![membershipPlanForm.priceMonthly, membershipPlanForm.price3mo, membershipPlanForm.price6mo, membershipPlanForm.price12mo].some(v => parseFloat(v) > 0)}
                      onClick={handleSaveMembershipPlan}
                    >
                      {editingMembershipPlan ? 'Save' : 'Create'}
                    </Button>
                  </div>
      </>
    );
  }


  function toggleMembershipPlanFeatureAccess(id: string) {
    setMembershipPlanForm(f => ({
      ...f,
      featureAccess: f.featureAccess.includes(id) ? f.featureAccess.filter(x => x !== id) : [...f.featureAccess, id],
    }));
  }

  async function handleAssignPlan(u: UserData, planId: string, planName: string) {
    setAssigningPlan(u.id);
    try {
      await assignCoachingPlan(u.id, planId, planName);
      toast.success(`${u.displayName} assigned to ${planName}`);
      await loadUsers();
    } catch { toast.error('Failed to assign plan'); }
    finally { setAssigningPlan(null); }
  }

  async function handleRevokePlan(u: UserData) {
    setAssigningPlan(u.id);
    try {
      await revokeCoachingPlan(u.id);
      toast.success(`Coaching plan revoked from ${u.displayName}`);
      await loadUsers();
    } catch { toast.error('Failed to revoke plan'); }
    finally { setAssigningPlan(null); }
  }

  async function loadCoachingApplications() {
    setLoadingApplications(true);
    try {
      setCoachingApplications(await getCoachingApplications());
    } catch { toast.error('Failed to load coaching applications'); }
    finally { setLoadingApplications(false); }
  }

  async function handleApproveApplication(app: CoachingApplication) {
    if (!user) return;
    setReviewingApp(app.id);
    try {
      // The coach is chosen in the same step. Approving used to leave the
      // member on nobody's dashboard until someone remembered the dropdown
      // in Users, so a paying coaching client could go unseen.
      const coachId = appCoach[app.id] && appCoach[app.id] !== 'none' ? appCoach[app.id] : null;
      if (coachId) {
        await setUserTrainer(app.userId, coachId);
        setUsers(prev => prev.map(x => x.id === app.userId ? { ...x, trainerId: coachId } : x));
      }
      await approveCoachingApplication(app, user.uid);
      toast.success(coachId ? `${app.userName} approved and assigned to their coach` : `${app.userName} approved — they've been notified to pay`);
      setCoachingApplications(prev => prev.map(a => a.id === app.id ? { ...a, status: 'approved' } : a));
      notifyCoachingStatusEmail(app.id);
    } catch { toast.error('Failed to approve application'); }
    finally { setReviewingApp(null); }
  }

  async function handleRejectApplication() {
    if (!user || !rejectingApp) return;
    setReviewingApp(rejectingApp.id);
    try {
      await rejectCoachingApplication(rejectingApp, user.uid, rejectReason.trim() || undefined);
      toast.success(`${rejectingApp.userName}'s application rejected`);
      setCoachingApplications(prev => prev.map(a => a.id === rejectingApp.id ? { ...a, status: 'rejected' } : a));
      notifyCoachingStatusEmail(rejectingApp.id);
      setRejectingApp(null);
      setRejectReason('');
    } catch { toast.error('Failed to reject application'); }
    finally { setReviewingApp(null); }
  }

  async function handleDeleteApplication(app: CoachingApplication) {
    // Worth spelling out that this unblocks re-application, because that's a
    // real side effect rather than housekeeping: submitCoachingApplication()
    // refuses a second submission while any application doc exists.
    if (!confirm(`Delete ${app.userName}'s application? This removes the intake form permanently and lets them apply again.`)) return;
    setDeletingApp(app.id);
    try {
      await deleteCoachingApplication(app.id);
      setCoachingApplications(prev => prev.filter(a => a.id !== app.id));
      toast.success('Application deleted');
    } catch { toast.error('Failed to delete application'); }
    finally { setDeletingApp(null); }
  }

  async function notifyCoachingStatusEmail(applicationId: string) {
    if (!user) return;
    try {
      const token = await getIdToken(user);
      await fetch('/api/email/coaching-status', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ applicationId }),
      });
    } catch {
      // Non-fatal — coaching status email is best-effort
    }
  }

  async function handleResetTrial(u: UserData) {
    if (!user) return;
    if (!confirm(`Make ${u.displayName || 'this user'} eligible for a trial again? They'll get the full trial on their next checkout instead of being billed immediately.`)) return;
    setResettingTrial(u.id);
    try {
      const token = await getIdToken(user);
      const res = await fetch('/api/admin/reset-trial', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: u.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to reset trial');
      toast.success(data.alreadyEligible ? 'Already eligible for a trial' : 'Trial eligibility restored');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to reset trial');
    } finally {
      setResettingTrial(null);
    }
  }

  async function handleEmailUser() {
    if (!user || !emailingMember) return;
    setSendingEmail(true);
    try {
      const token = await getIdToken(user);
      const res = await fetch('/api/admin/email-user', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: emailingMember.id, subject: emailDraft.subject, body: emailDraft.body }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to send');
      toast.success(`Sent to ${emailingMember.displayName || emailingMember.email}`);
      setEmailingMember(null);
      setEmailDraft({ subject: '', body: '' });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to send');
    } finally { setSendingEmail(false); }
  }

  type MembershipAction = 'active' | 'none' | 'cancel_at_period_end';

  /**
   * Grant, keep, cancel at period end, or cancel now — all through the
   * server, so a member with a real Stripe subscription has that
   * subscription changed to match. A client-side status flip used to leave
   * Stripe billing them while the app called them "Free", until the next
   * webhook flipped them back. lib/adminMembership decides what each action
   * means; this only shows the result.
   */
  async function handleMembershipAction(u: UserData, action: MembershipAction) {
    if (!user) return;
    setTogglingMember(u.id);
    try {
      const token = await getIdToken(user);
      const res = await fetch('/api/admin/set-membership', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: u.id, status: action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to update membership');
      const name = u.displayName || 'Member';
      const current = (u as UserData & { membership?: { stripeSubscriptionId?: string } }).membership ?? {};
      if (action === 'cancel_at_period_end') {
        toast.success(`${name}'s membership ends at the close of their billing period`);
        setUsers(prev => prev.map(x => x.id === u.id ? { ...x, membership: { ...current, status: 'active', cancelAtPeriodEnd: true } } : x));
      } else if (action === 'none') {
        toast.success(`${name}'s membership cancelled`);
        setUsers(prev => prev.map(x => x.id === u.id ? { ...x, membership: { status: 'none' } } : x));
      } else {
        toast.success(data.action === 'keep' ? `${name} keeps their membership` : `${name} is now a member`);
        setUsers(prev => prev.map(x => x.id === u.id ? { ...x, membership: { ...current, status: 'active', cancelAtPeriodEnd: false } } : x));
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update membership');
    } finally { setTogglingMember(null); setCancellingMember(null); }
  }

  async function handleSetRole(u: UserData, role: 'user' | 'trainer') {
    if (!user || u.id === user.uid) return; // can't change your own role — avoids locking yourself out of /admin
    setChangingRole(u.id);
    try {
      await setUserRole(u.id, role);
      toast.success(`${u.displayName || 'User'} is now ${role === 'trainer' ? 'a trainer' : 'a regular user'}`);
      setUsers(prev => prev.map(x => x.id === u.id ? { ...x, role, ...(role === 'trainer' ? { trainerId: null } : {}) } : x));
    } catch { toast.error('Failed to update role'); }
    finally { setChangingRole(null); }
  }

  async function handleAssignTrainer(u: UserData, trainerId: string) {
    setAssigningTrainer(u.id);
    try {
      await setUserTrainer(u.id, trainerId || null);
      toast.success(trainerId ? `Assigned to trainer` : 'Unassigned from trainer');
      setUsers(prev => prev.map(x => x.id === u.id ? { ...x, trainerId: trainerId || null } : x));
    } catch { toast.error('Failed to assign trainer'); }
    finally { setAssigningTrainer(null); }
  }

  function toggleLockedFeature(f: string) {
    setMembership(m => ({
      ...m,
      lockedFeatures: (m.lockedFeatures ?? []).includes(f) ? (m.lockedFeatures ?? []).filter(x => x !== f) : [...(m.lockedFeatures ?? []), f],
    }));
  }

  async function loadChannels() {
    setChannelsLoading(true);
    // Admins manage every channel in the install, not just the ones under
    // whatever trainerId their own account happens to carry.
    try {
      const loaded = await getChannels(channelScopeFor(profile?.role, profile?.trainerId, user?.uid));
      // One-shot repair of channels created before the fix above: anything an
      // admin created carried that admin's uid as its trainerId and was
      // therefore invisible to members. Clearing it here, on the admin's own
      // visit, needs no migration script and no action from anyone.
      if (profile?.role === 'admin' && user) {
        const stale = loaded.filter((c) => c.trainerId && c.trainerId === user.uid);
        if (stale.length > 0) {
          await Promise.all(stale.map((c) => clearChannelScope(c.id).catch(() => {})));
          for (const c of stale) delete c.trainerId;
        }
      }
      setChannels(loaded);
    }
    catch { toast.error('Failed to load channels'); }
    finally { setChannelsLoading(false); }
  }

  async function handleSaveChannel() {
    if (!user || !channelForm.name.trim()) return;
    setSavingChannel(true);
    try {
      const data = {
        name: channelForm.name.trim(),
        description: channelForm.description.trim() || undefined,
        emoji: channelForm.emoji.trim() || undefined,
        photoUploadEnabled: channelForm.photoUploadEnabled,
        // Clips ride on the photo picker, so they cannot be on while photos
        // are off. The toggle is merely disabled in that state, which left
        // an earlier "on" in the form and saved a channel the list showed
        // as photos-off that still accepted video.
        videoUploadEnabled: channelForm.photoUploadEnabled && channelForm.videoUploadEnabled,
        // Same dependency: a carousel is several uploads, so it means nothing
        // with uploads off. Clamped so a stale form can never save more than
        // the rules will accept.
        maxMediaPerPost: channelForm.photoUploadEnabled ? Math.min(MAX_MEDIA_PER_POST, Math.max(1, channelForm.maxMediaPerPost)) : 1,
        slowModeDays: channelForm.slowModeDays,
        allowUserPosts: channelForm.allowUserPosts,
        // Stored explicitly both ways so switching a board back to chat
        // actually clears it (updateChannel drops undefined).
        kind: channelForm.kind,
        createdBy: user.uid,
        // Only a TRAINER's channel is scoped to a roster. An admin's channel
        // is the platform's — Start Here, announcements — and must reach
        // every member. This used to fall back to the admin's own uid,
        // which scoped every admin-created channel to a trainer who does
        // not exist, hiding it from everyone but the admin.
        trainerId: profile?.role === 'trainer' ? user.uid : undefined,
      };
      if (editingChannel) {
        await updateChannel(editingChannel.id, data);
        // updateChannel strips undefined, so an admin's save cannot remove a
        // stale trainer scope on its own.
        if (profile?.role !== 'trainer' && editingChannel.trainerId) await clearChannelScope(editingChannel.id);
        toast.success('Channel updated');
      } else {
        await createChannel(data as Parameters<typeof createChannel>[0]);
        toast.success('Channel created');
      }
      setShowChannelForm(false);
      setEditingChannel(null);
      setChannelForm({ name: '', description: '', emoji: '', photoUploadEnabled: true, videoUploadEnabled: false, maxMediaPerPost: 1, slowModeDays: 0, allowUserPosts: true, kind: 'chat' });
      await loadChannels();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save channel';
      toast.error(msg, { duration: 6000 });
      console.error('[Admin] channel save error:', msg);
    } finally {
      setSavingChannel(false);
    }
  }

  async function handleDeleteChannel(ch: Channel) {
    if (!confirm(`Delete #${ch.name}? All posts will be lost.`)) return;
    try {
      await deleteChannel(ch.id);
      setChannels(prev => prev.filter(c => c.id !== ch.id));
      toast.success('Channel deleted');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete channel', { duration: 6000 });
    }
  }

  // Reorder the list as shown and persist every position. The whole list
  // is written each time so a channel with no order yet (created before
  // ordering existed) gets one the first time anything moves.
  const [savingOrder, setSavingOrder] = useState(false);
  async function moveChannel(ch: Channel, to: 'up' | 'down' | 'top') {
    const from = channels.findIndex((c) => c.id === ch.id);
    if (from < 0) return;
    const target = to === 'top' ? 0 : to === 'up' ? from - 1 : from + 1;
    if (target < 0 || target >= channels.length || target === from) return;
    const next = [...channels];
    next.splice(from, 1);
    next.splice(target, 0, ch);
    const before = channels;
    setChannels(next.map((c, i) => ({ ...c, sortOrder: i })));
    setSavingOrder(true);
    try { await saveChannelOrder(next.map((c) => c.id)); }
    catch (err) {
      setChannels(before);
      toast.error(err instanceof Error ? err.message : 'Could not save the order');
    } finally { setSavingOrder(false); }
  }

  function startEditChannel(ch: Channel) {
    setEditingChannel(ch);
    setChannelForm({
      name: ch.name,
      description: ch.description ?? '',
      emoji: ch.emoji ?? '',
      photoUploadEnabled: ch.photoUploadEnabled,
      videoUploadEnabled: ch.videoUploadEnabled ?? false,
      maxMediaPerPost: ch.maxMediaPerPost ?? 1,
      slowModeDays: ch.slowModeDays,
      allowUserPosts: ch.allowUserPosts ?? true,
      kind: ch.kind ?? 'chat',
    });
    setShowChannelForm(true);
  }

  function renderChannelForm() {
    return (
      <>
        <h3 className="text-sm font-bold text-white">{editingChannel ? 'Edit Channel' : 'Create Channel'}</h3>
        <div className="flex gap-2">
          <input
            value={channelForm.emoji}
            onChange={e => setChannelForm(f => ({ ...f, emoji: e.target.value }))}
            placeholder="📢"
            maxLength={2}
            className="w-14 text-center bg-surface border border-white/10 rounded-xl px-2 py-2.5 text-sm text-white focus:outline-none focus:border-accent/50"
          />
          <input
            value={channelForm.name}
            onChange={e => setChannelForm(f => ({ ...f, name: e.target.value }))}
            placeholder="Channel name"
            className="flex-1 bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50"
          />
        </div>
        <input
          value={channelForm.description}
          onChange={e => setChannelForm(f => ({ ...f, description: e.target.value }))}
          placeholder="Description (optional)"
          className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50"
        />
        {/* What the channel is FOR. A chat channel is a feed; an ideas board
            turns every post into a suggestion members vote on and you stamp
            with a status. Same posts, same moderation, same mute. */}
        <div>
          <label className="text-xs text-text-secondary mb-1.5 block">Channel type</label>
          <div className="grid grid-cols-2 gap-2">
            {([['chat', 'Chat', 'A normal feed. Posts, photos, replies.'], ['ideas', 'Ideas board', 'Members suggest features and upvote. You mark Planned, Building, Shipped.']] as const).map(([k, label, hint]) => (
              <button
                key={k}
                type="button"
                onClick={() => setChannelForm(f => ({ ...f, kind: k }))}
                className={`text-left rounded-xl border px-3 py-2.5 transition-colors ${channelForm.kind === k ? 'border-accent bg-accent/10' : 'border-white/10 bg-surface hover:border-white/20'}`}
              >
                <p className="text-sm font-semibold text-white flex items-center gap-1.5">{k === 'ideas' && <Lightbulb className="w-3.5 h-3.5 text-accent" />}{label}</p>
                <p className="text-[11px] text-text-secondary mt-0.5 leading-snug">{hint}</p>
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="text-xs text-text-secondary mb-1.5 block">Slow Mode</label>
          <div className="flex gap-2">
            {([0, 7, 21, 30] as const).map(d => (
              <button
                key={d}
                onClick={() => setChannelForm(f => ({ ...f, slowModeDays: d }))}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${channelForm.slowModeDays === d ? 'bg-accent text-black' : 'bg-surface-elevated text-text-secondary'}`}
              >
                {d === 0 ? 'Off' : `${d}d`}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-white">Photo Upload</p>
            <p className="text-xs text-text-secondary">Allow users to attach images</p>
          </div>
          <button
            onClick={() => setChannelForm(f => ({ ...f, photoUploadEnabled: !f.photoUploadEnabled }))}
            className={`w-11 h-6 rounded-full transition-colors relative ${channelForm.photoUploadEnabled ? 'bg-accent' : 'bg-surface-elevated'}`}
          >
            <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${channelForm.photoUploadEnabled ? 'left-6' : 'left-1'}`} />
          </button>
        </div>
        {/* Off by default, and only offered once photos are on — the same
            picker handles both, so clips with photo upload disabled would be
            unreachable. A photo takes seconds to check; a clip has to be
            watched, so this is a moderation decision per channel, not a
            global one. */}
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-white">Video Upload</p>
            <p className="text-xs text-text-secondary">
              {channelForm.photoUploadEnabled
                ? 'Allow users to attach clips, up to 50 MB each'
                : 'Turn photo upload on first — both use the same attach button'}
            </p>
          </div>
          <button
            disabled={!channelForm.photoUploadEnabled}
            onClick={() => setChannelForm(f => ({ ...f, videoUploadEnabled: !f.videoUploadEnabled }))}
            className={`w-11 h-6 rounded-full transition-colors relative disabled:opacity-40 ${channelForm.videoUploadEnabled && channelForm.photoUploadEnabled ? 'bg-accent' : 'bg-surface-elevated'}`}
          >
            <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${channelForm.videoUploadEnabled && channelForm.photoUploadEnabled ? 'left-6' : 'left-1'}`} />
          </button>
        </div>
        {/* Carousel length. 1 is a single attachment, exactly what channels
            did before; anything above turns the attach button into a
            multi-picker and the post into a swipeable carousel. */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <div>
              <p className="text-sm font-medium text-white">Media Per Post</p>
              <p className="text-xs text-text-secondary">
                {channelForm.photoUploadEnabled
                  ? (channelForm.maxMediaPerPost > 1 ? `Up to ${channelForm.maxMediaPerPost} photos or clips, swiped as a carousel` : 'One photo or clip per post')
                  : 'Turn photo upload on first'}
              </p>
            </div>
            <span className="text-lg font-bold text-accent tabular-nums w-8 text-right">{channelForm.photoUploadEnabled ? channelForm.maxMediaPerPost : 1}</span>
          </div>
          <input
            type="range"
            min={1}
            max={MAX_MEDIA_PER_POST}
            step={1}
            disabled={!channelForm.photoUploadEnabled}
            value={channelForm.photoUploadEnabled ? channelForm.maxMediaPerPost : 1}
            onChange={e => setChannelForm(f => ({ ...f, maxMediaPerPost: Number(e.target.value) }))}
            className="w-full accent-[rgb(var(--accent-rgb))] disabled:opacity-40"
            aria-label="Media per post"
          />
        </div>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-white">Allow User Posts</p>
            <p className="text-xs text-text-secondary">Off = announcement-only, only admin/trainer can post</p>
          </div>
          <button
            onClick={() => setChannelForm(f => ({ ...f, allowUserPosts: !f.allowUserPosts }))}
            className={`w-11 h-6 rounded-full transition-colors relative ${channelForm.allowUserPosts ? 'bg-accent' : 'bg-surface-elevated'}`}
          >
            <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${channelForm.allowUserPosts ? 'left-6' : 'left-1'}`} />
          </button>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" fullWidth onClick={() => { setShowChannelForm(false); setEditingChannel(null); }}>Cancel</Button>
          <Button fullWidth loading={savingChannel} disabled={!channelForm.name.trim()} onClick={handleSaveChannel}>
            {editingChannel ? 'Save' : 'Create'}
          </Button>
        </div>
      </>
    );
  }

  async function loadNotifConfig() {
    setNotifLoading(true);
    try {
      const cfg = await getNotificationConfig();
      if (cfg) setNotifConfig(cfg);
    } catch { /* use defaults */ }
    finally { setNotifLoading(false); }
  }

  async function handleSaveNotifConfig() {
    setSavingNotifConfig(true);
    try {
      await saveNotificationConfig(notifConfig);
      toast.success('Auto-notification rules saved');
    } catch { toast.error('Failed to save'); }
    finally { setSavingNotifConfig(false); }
  }

  async function handleSendManualNotif() {
    if (!manualNotif.title.trim() || !manualNotif.body.trim() || !user) return;
    setSendingNotif(true);
    try {
      if (manualNotif.target === 'all') {
        const userIds = clients.map(c => c.id);
        await sendNotificationToAll(userIds, {
          trainerId: user.uid,
          title: manualNotif.title.trim(),
          body: manualNotif.body.trim(),
          type: 'manual',
        });
        toast.success(`Sent to ${userIds.length} clients`);
      } else {
        await sendNotification({
          userId: manualNotif.target,
          trainerId: user.uid,
          title: manualNotif.title.trim(),
          body: manualNotif.body.trim(),
          type: 'manual',
        });
        const name = clients.find(c => c.id === manualNotif.target)?.displayName || 'client';
        toast.success(`Sent to ${name}`);
      }
      setManualNotif(m => ({ ...m, title: '', body: '' }));
    } catch { toast.error('Failed to send notification'); }
    finally { setSendingNotif(false); }
  }

  async function handleRunCronNow() {
    if (!user) return;
    setProcessingCron(true);
    try {
      const token = await getIdToken(user);
      const res = await fetch('/api/admin/run-notifications', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const text = await res.text();
      let data: { sent?: unknown[]; error?: string; debug?: { rulesEnabled?: Record<string, boolean>; aiEnabled?: boolean; usersConsidered?: number; usersWithActiveProgram?: number } };
      try { data = JSON.parse(text); }
      catch { throw new Error(`Server returned a non-JSON response (status ${res.status}). Check the server logs: pm2 logs warfare-fitness.`); }
      if (res.ok) {
        const sentCount = data.sent?.length ?? 0;
        if (sentCount === 0 && data.debug) {
          const { rulesEnabled, aiEnabled, usersConsidered, usersWithActiveProgram } = data.debug;
          const noRulesOn = !rulesEnabled?.missed_workout && !rulesEnabled?.streak_reminder && !rulesEnabled?.weekly_recap && !aiEnabled;
          toast(
            noRulesOn
              ? `0 sent — no rules are enabled. Toggle a rule and click "Save Rules" first, then Run Now.`
              : `0 sent — ${usersConsidered ?? 0} users checked (${usersWithActiveProgram ?? 0} with an active program), but none matched any enabled rule right now.`,
            { icon: 'ℹ️', duration: 8000 }
          );
        } else {
          toast.success(`Auto-notifications processed — ${sentCount} sent`);
        }
      } else {
        throw new Error(data.error || `Request failed (status ${res.status})`);
      }
    } catch (err) {
      toast.error(`Failed to run: ${err instanceof Error ? err.message : String(err)}`, { duration: 8000 });
    }
    finally { setProcessingCron(false); }
  }

  // ── Exercise Library ────────────────────────────────────────────────────────
  async function loadExerciseLibrary() {
    setLibraryLoading(true);
    try { setExerciseLibrary(await getExerciseVideos({ fresh: true })); } catch { /* noop */ }
    finally { setLibraryLoading(false); }
    try {
      const taxonomy = await getExerciseTaxonomy();
      if (taxonomy) {
        if (taxonomy.muscleGroups.length > 0) setMuscleCategories(taxonomy.muscleGroups);
        if (taxonomy.equipment.length > 0) setEquipmentOptions(taxonomy.equipment);
      }
    } catch { /* noop — falls back to the built-in defaults */ }
  }

  async function addCategory(kind: 'muscleGroups' | 'equipment', value: string) {
    const trimmed = value.trim();
    if (!trimmed) return;
    const current = kind === 'muscleGroups' ? muscleCategories : equipmentOptions;
    if (current.some(c => c.toLowerCase() === trimmed.toLowerCase())) {
      toast.error(`"${trimmed}" already exists`);
      return;
    }
    const next = [...current, trimmed];
    setSavingTaxonomy(true);
    try {
      await saveExerciseTaxonomy({
        muscleGroups: kind === 'muscleGroups' ? next : muscleCategories,
        equipment: kind === 'equipment' ? next : equipmentOptions,
      });
      if (kind === 'muscleGroups') { setMuscleCategories(next); setNewCategoryInput(''); }
      else { setEquipmentOptions(next); setNewEquipmentInput(''); }
    } catch {
      toast.error('Failed to save — try again');
    } finally {
      setSavingTaxonomy(false);
    }
  }

  async function removeCategory(kind: 'muscleGroups' | 'equipment', value: string) {
    const inUse = kind === 'muscleGroups'
      ? exerciseLibrary.filter(ex => ex.muscleGroups.includes(value)).length
      : exerciseLibrary.filter(ex => ex.equipment.includes(value)).length;
    if (inUse > 0 && !confirm(`"${value}" is still tagged on ${inUse} exercise${inUse !== 1 ? 's' : ''}. Removing it from the list won't untag those exercises — just hides it from the picker for future edits. Continue?`)) {
      return;
    }
    const current = kind === 'muscleGroups' ? muscleCategories : equipmentOptions;
    const next = current.filter(c => c !== value);
    setSavingTaxonomy(true);
    try {
      await saveExerciseTaxonomy({
        muscleGroups: kind === 'muscleGroups' ? next : muscleCategories,
        equipment: kind === 'equipment' ? next : equipmentOptions,
      });
      if (kind === 'muscleGroups') setMuscleCategories(next);
      else setEquipmentOptions(next);
    } catch {
      toast.error('Failed to save — try again');
    } finally {
      setSavingTaxonomy(false);
    }
  }

  function startEditEx(ex?: ExerciseVideo) {
    if (ex) {
      setEditingEx(ex);
      setExForm({
        name: ex.name,
        aliases: ex.aliases.join(', '),
        muscleGroups: ex.muscleGroups.join(', '),
        equipment: ex.equipment.join(', '),
      });
    } else {
      setEditingEx(null);
      setExForm({ name: '', aliases: '', muscleGroups: '', equipment: '' });
    }
    setExFile(null);
    setExUploadProgress(0);
    setShowExForm(true);
  }

  // Shared by both the "Add Single" form (top of the list) and the inline
  // edit form (rendered in place of whichever row you clicked the pencil
  // on) — no scrolling either way since the form now opens exactly where
  // you are instead of somewhere else on the page.
  function renderExerciseForm() {
    return (
      <>
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">{editingEx ? 'Edit Exercise' : 'New Exercise'}</h3>
          <button onClick={() => { setShowExForm(false); setEditingEx(null); }}><XIcon className="w-4 h-4 text-text-secondary" /></button>
        </div>
        <Input placeholder="Exercise name (e.g. Barbell Back Squat)" value={exForm.name} onChange={e => setExForm(f => ({ ...f, name: e.target.value }))} />
        <Input placeholder="Aliases — comma separated (e.g. squat, back squat, bb squat)" value={exForm.aliases} onChange={e => setExForm(f => ({ ...f, aliases: e.target.value }))} />

        {/* Tap-to-select chips instead of free text — typing "chest" vs "Chest"
            silently didn't match the canonical MUSCLE_CATEGORIES list used by
            the library's filter chips, which is exactly why existing
            exercises couldn't be cleanly reassigned to a category. */}
        <div>
          <label className="text-xs text-text-secondary mb-1.5 block">Muscle Groups</label>
          <div className="flex flex-wrap gap-1.5">
            {muscleCategories.map(cat => {
              const selected = exForm.muscleGroups.split(',').map(s => s.trim()).filter(Boolean).includes(cat);
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    const current = exForm.muscleGroups.split(',').map(s => s.trim()).filter(Boolean);
                    const next = selected ? current.filter(c => c !== cat) : [...current, cat];
                    setExForm(f => ({ ...f, muscleGroups: next.join(', ') }));
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    selected ? 'bg-accent text-black' : 'bg-surface-elevated text-text-secondary hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="text-xs text-text-secondary mb-1.5 block">Equipment</label>
          <div className="flex flex-wrap gap-1.5">
            {equipmentOptions.map(eq => {
              const selected = exForm.equipment.split(',').map(s => s.trim()).filter(Boolean).includes(eq);
              return (
                <button
                  key={eq}
                  type="button"
                  onClick={() => {
                    const current = exForm.equipment.split(',').map(s => s.trim()).filter(Boolean);
                    const next = selected ? current.filter(c => c !== eq) : [...current, eq];
                    setExForm(f => ({ ...f, equipment: next.join(', ') }));
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    selected ? 'bg-accent text-black' : 'bg-surface-elevated text-text-secondary hover:text-white'
                  }`}
                >
                  {eq}
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <label className="text-xs text-text-secondary mb-1 block">Video file (MP4, MOV, WebM)</label>
          {editingEx?.videoUrl && !exFile && (
            <button
              type="button"
              onClick={() => setPreviewVideo(editingEx.videoUrl)}
              className={`w-full h-28 mb-2 rounded-xl flex items-center justify-center relative overflow-hidden transition-colors ${editingEx.thumbnailUrl ? 'bg-black' : 'bg-white/10 hover:bg-accent/20'}`}
            >
              {editingEx.thumbnailUrl && (
                // eslint-disable-next-line @next/next/no-img-element -- user/admin-uploaded media from storage; next/image would need every storage host allowlisted
                <img src={editingEx.thumbnailUrl} alt={editingEx.name} className="absolute inset-0 w-full h-full object-cover" />
              )}
              <div className={`relative z-10 w-10 h-10 rounded-full flex items-center justify-center ${editingEx.thumbnailUrl ? 'bg-black/50' : ''}`}>
                <Play className={`w-5 h-5 ${editingEx.thumbnailUrl ? 'text-white' : 'text-accent'}`} />
              </div>
            </button>
          )}
          <input
            type="file"
            accept="video/*"
            className="text-sm text-text-secondary w-full"
            onChange={e => setExFile(e.target.files?.[0] ?? null)}
          />
          {editingEx?.videoUrl && !exFile && (
            <p className="text-xs text-text-tertiary mt-1">Tap the preview above to confirm this is the right clip — upload a new file to replace it.</p>
          )}
        </div>
        {savingEx && exUploadProgress > 0 && exUploadProgress < 100 && (
          <div className="w-full bg-white/10 rounded-full h-1.5">
            <div className="bg-accent h-1.5 rounded-full transition-all" style={{ width: `${exUploadProgress}%` }} />
          </div>
        )}
        <Button onClick={handleSaveEx} loading={savingEx} className="w-full">
          {savingEx ? (exUploadProgress > 0 ? `Uploading ${exUploadProgress}%…` : 'Saving…') : 'Save Exercise'}
        </Button>
      </>
    );
  }

  async function handleSaveEx() {
    if (!user || !exForm.name.trim()) { toast.error('Exercise name required'); return; }
    if (!editingEx && !exFile) { toast.error('Please select a video file'); return; }
    setSavingEx(true);
    try {
      let videoUrl = editingEx?.videoUrl ?? '';
      let thumbnailUrl = editingEx?.thumbnailUrl;
      if (exFile) {
        const oldVideoUrl = editingEx?.videoUrl;
        const oldThumbnailUrl = editingEx?.thumbnailUrl;
        videoUrl = await uploadVideo(storageProvider, user, exFile, 'exerciseLibrary', setExUploadProgress);
        const thumbBlob = await extractVideoThumbnail(exFile).catch(() => null);
        if (thumbBlob) {
          const thumbFile = new File([thumbBlob], 'thumb.jpg', { type: 'image/jpeg' });
          thumbnailUrl = await uploadVideo(storageProvider, user, thumbFile, 'exerciseLibrary').catch(() => thumbnailUrl);
        }
        // Clean up the files being replaced now that the new ones are safely uploaded.
        if (oldVideoUrl && oldVideoUrl !== videoUrl) deleteVideo(storageProvider, user, oldVideoUrl);
        if (oldThumbnailUrl && oldThumbnailUrl !== thumbnailUrl) deleteVideo(storageProvider, user, oldThumbnailUrl);
      }
      const payload = {
        name: exForm.name.trim(),
        aliases: exForm.aliases.split(',').map(s => s.trim()).filter(Boolean),
        muscleGroups: exForm.muscleGroups.split(',').map(s => s.trim()).filter(Boolean),
        equipment: exForm.equipment.split(',').map(s => s.trim()).filter(Boolean),
        videoUrl,
        ...(thumbnailUrl ? { thumbnailUrl } : {}),
        uploadedBy: user.uid,
      };
      await saveExerciseVideo(payload, editingEx?.id);
      toast.success(editingEx ? 'Exercise updated' : 'Exercise added to library');
      setShowExForm(false);
      setEditingEx(null);
      await loadExerciseLibrary();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`Failed to save exercise: ${msg}`, { duration: 6000 });
      console.error(err);
    } finally {
      setSavingEx(false);
      setExUploadProgress(0);
    }
  }

  async function handleDeleteEx(id: string) {
    if (!confirm('Delete this exercise from the library?')) return;
    const ex = exerciseLibrary.find(e => e.id === id);
    try {
      await deleteExerciseVideo(id);
      setExerciseLibrary(prev => prev.filter(e => e.id !== id));
      toast.success('Deleted');
      if (user && ex) {
        deleteVideo(storageProvider, user, ex.videoUrl);
        deleteVideo(storageProvider, user, ex.thumbnailUrl);
      }
    } catch { toast.error('Failed to delete'); }
  }

  // Applies a library cleanup file: renames, regroups and removes duplicate
  // entries. Video files are never deleted here, unlike the single delete
  // above, because saved programs link straight to the file.
  const [cleaningLibrary, setCleaningLibrary] = useState(false);
  async function handleCleanupFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCleaningLibrary(true);
    try {
      let parsed: unknown;
      try { parsed = JSON.parse(await file.text()); } catch { throw new Error('That file is not valid JSON'); }
      const problem = cleanupFileProblem(parsed);
      if (problem) throw new Error(problem);
      const fresh = await getExerciseVideos({ fresh: true });
      const plan = planCleanup((parsed as { ops: CleanupOp[] }).ops, fresh.map((v) => ({ id: v.id, name: v.name, videoUrl: v.videoUrl })));
      const renames = plan.updates.filter((u) => u.name !== u.from).length;
      if (plan.updates.length + plan.deletes.length === 0) { toast('Nothing to do: the library no longer matches this file.'); return; }
      if (!confirm(`Clean up the exercise library?\n\n${renames} names corrected\n${plan.updates.length - renames} muscle groups or aliases corrected\n${plan.deletes.length} duplicate entries removed (the video files are kept)\n${plan.skipped} steps skipped because the clip has changed\n\nThis changes the live library.`)) return;
      let done = 0;
      for (const u of plan.updates) { await updateExerciseVideoDetails(u.id, { name: u.name, muscleGroups: u.muscleGroups, aliases: u.aliases }); done++; }
      for (const d of plan.deletes) { await deleteExerciseVideo(d.id); done++; }
      await loadExerciseLibrary();
      toast.success(`Library cleaned: ${done} changes made.`, { duration: 8000 });
    } catch (err) {
      toast.error(`Cleanup stopped: ${err instanceof Error ? err.message : String(err)}. Changes already made are kept; run the file again to finish.`, { duration: 12000 });
      loadExerciseLibrary();
    } finally {
      setCleaningLibrary(false);
    }
  }

  // Pulls a frame straight off each hosted video URL and saves it back.
  // `force: false` only fills in videos with no thumbnail at all (the
  // original one-time-cleanup use case); `force: true` regenerates every
  // video's thumbnail, including ones that already have one — needed
  // because some earlier thumbnails were bad captures (a black/near-black
  // frame grabbed before the video's decoder had anything buffered) that
  // still counted as "has a thumbnailUrl" and so never got backfilled.
  async function handleBackfillThumbnails(force = false) {
    if (!user) return;
    const targets = force
      ? exerciseLibrary.filter(e => e.videoUrl)
      : exerciseLibrary.filter(e => !e.thumbnailUrl && e.videoUrl);
    if (targets.length === 0) { toast('Every exercise already has a thumbnail'); return; }
    setBackfillRunning(true);
    setBackfillProgress({ done: 0, total: targets.length, failed: 0 });
    let failed = 0;
    for (const ex of targets) {
      try {
        const blob = await extractVideoThumbnailFromUrl(ex.videoUrl);
        if (!blob) throw new Error('no frame');
        const thumbFile = new File([blob], 'thumb.jpg', { type: 'image/jpeg' });
        const thumbnailUrl = await uploadVideo(storageProvider, user, thumbFile, 'exerciseLibrary');
        await updateExerciseVideoThumbnail(ex.id, thumbnailUrl);
        setExerciseLibrary(prev => prev.map(e => e.id === ex.id ? { ...e, thumbnailUrl } : e));
      } catch {
        failed++;
      }
      setBackfillProgress(prev => ({ ...prev, done: prev.done + 1, failed }));
    }
    setBackfillRunning(false);
    if (failed > 0) {
      toast.error(`Backfilled ${targets.length - failed} of ${targets.length} — ${failed} couldn't be read (likely a CORS-blocked host)`, { duration: 6000 });
    } else {
      toast.success(`Generated thumbnails for ${targets.length} exercise${targets.length !== 1 ? 's' : ''}`);
    }
  }

  // ── Bulk upload ──────────────────────────────────────────────────────────────
  function handleBulkFilePick(files: FileList | null) {
    if (!files) return;
    const newItems: BulkFile[] = Array.from(files)
      .filter(f => f.type.startsWith('video/'))
      .map(f => ({
        id: Math.random().toString(36).slice(2),
        file: f,
        name: parseExerciseName(f.name),
        aliases: '',
        status: 'pending',
      }));
    setBulkFiles(prev => [...prev, ...newItems]);
  }

  function updateBulkFile(id: string, patch: Partial<Pick<BulkFile, 'name' | 'aliases'>>) {
    setBulkFiles(prev => prev.map(f => f.id === id ? { ...f, ...patch } : f));
  }

  function removeBulkFile(id: string) {
    setBulkFiles(prev => prev.filter(f => f.id !== id));
  }

  async function handleBulkUpload() {
    if (!user || bulkFiles.filter(f => f.status === 'pending').length === 0) return;
    setBulkUploading(true);
    const pending = bulkFiles.filter(f => f.status === 'pending');
    let done = 0;
    let failed = 0;

    await Promise.all(pending.map(async (item) => {
      setBulkFiles(prev => prev.map(f => f.id === item.id ? { ...f, status: 'uploading' } : f));
      try {
        const videoUrl = await uploadVideo(storageProvider, user, item.file, 'exerciseLibrary', (pct) => {
          setBulkProgress(prev => ({ ...prev, [item.id]: pct }));
        });
        const thumbBlob = await extractVideoThumbnail(item.file).catch(() => null);
        const thumbnailUrl = thumbBlob
          ? await uploadVideo(storageProvider, user, new File([thumbBlob], 'thumb.jpg', { type: 'image/jpeg' }), 'exerciseLibrary').catch(() => undefined)
          : undefined;
        await saveExerciseVideo({
          name: item.name.trim(),
          aliases: item.aliases.split(',').map(s => s.trim()).filter(Boolean),
          muscleGroups: [bulkCategory],
          equipment: [bulkEquipment],
          videoUrl,
          ...(thumbnailUrl ? { thumbnailUrl } : {}),
          uploadedBy: user.uid,
        });
        setBulkFiles(prev => prev.map(f => f.id === item.id ? { ...f, status: 'done' } : f));
        done++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error('Bulk upload error:', msg);
        setBulkFiles(prev => prev.map(f => f.id === item.id ? { ...f, status: 'error', errorMsg: msg } : f));
        failed++;
      }
    }));

    setBulkUploading(false);
    if (done > 0) toast.success(`${done} exercise${done !== 1 ? 's' : ''} uploaded!`);
    if (failed > 0) toast.error(`${failed} failed — check red items`);
    if (done > 0) {
      setBulkFiles(prev => prev.filter(f => f.status !== 'done'));
      await loadExerciseLibrary();
    }
  }

  async function handleSaveSettings() {
    setSavingSettings(true);
    try {
      await setSystemConfig({
        ...settingsForm,
        onboardingCopy: {
          whyPrice: settingsForm.onboardingCopy.whyPrice.trim(),
          offerStack: settingsForm.onboardingCopy.offerStack
            .map((r) => ({ title: String(r?.title ?? '').trim(), body: String(r?.body ?? '').trim() }))
            .filter((r) => r.title.length > 0),
        },
      });
      toast.success('Settings saved');
    } catch { toast.error('Failed to save settings'); }
    finally { setSavingSettings(false); }
  }

  function updateLandingFeature(i: number, patch: Partial<{ title: string; desc: string; tierNote: string }>) {
    setLandingForm(f => ({
      ...f,
      features: f.features.map((feat, idx) => idx === i ? { ...feat, ...patch } : feat),
    }));
  }

  function addLandingFeature() {
    setLandingForm(f => ({ ...f, features: [...f.features, { title: '', desc: '' }] }));
  }

  function removeLandingFeature(i: number) {
    setLandingForm(f => ({ ...f, features: f.features.filter((_, idx) => idx !== i) }));
  }

  // "What it replaces" rows. Kept as one nested object so a save writes the
  // whole comparison at once — a half-edited table with a stale total is
  // worse than the old one.
  function stackRows() { return landingForm.stackComparison?.rows ?? []; }
  function setStack(patch: Partial<NonNullable<LandingPageConfig['stackComparison']>>) {
    setLandingForm(f => ({ ...f, stackComparison: { rows: [], ...(f.stackComparison ?? {}), ...patch } }));
  }
  function updateStackRow(i: number, patch: Partial<{ name: string; replaces: string; pricePerMonth: number; currency: string }>) {
    setStack({ rows: stackRows().map((r, idx) => idx === i ? { ...r, ...patch } : r) });
  }
  function addStackRow() {
    const currency = stackRows()[0]?.currency ?? 'USD';
    setStack({ rows: [...stackRows(), { name: '', replaces: '', pricePerMonth: 0, currency }] });
  }
  function removeStackRow(i: number) {
    setStack({ rows: stackRows().filter((_, idx) => idx !== i) });
  }

  function updateSocialProof(i: number, value: string) {
    setLandingForm(f => ({
      ...f,
      socialProof: f.socialProof.map((line, idx) => idx === i ? value : line),
    }));
  }

  function addTestimonial() {
    setLandingForm(f => ({ ...f, testimonials: [...(f.testimonials ?? []), { name: '', quote: '' }] }));
  }

  function updateTestimonial(i: number, patch: Partial<{ name: string; quote: string }>) {
    setLandingForm(f => ({
      ...f,
      testimonials: (f.testimonials ?? []).map((t, idx) => idx === i ? { ...t, ...patch } : t),
    }));
  }

  function removeTestimonial(i: number) {
    setLandingForm(f => ({ ...f, testimonials: (f.testimonials ?? []).filter((_, idx) => idx !== i) }));
  }

  function updateTransformationPhoto(i: number, patch: Partial<{ caption: string }>) {
    setLandingForm(f => ({
      ...f,
      transformationPhotos: (f.transformationPhotos ?? []).map((p, idx) => idx === i ? { ...p, ...patch } : p),
    }));
  }

  function removeTransformationPhoto(i: number) {
    setLandingForm(f => ({ ...f, transformationPhotos: (f.transformationPhotos ?? []).filter((_, idx) => idx !== i) }));
  }

  // Generic CSV export — quotes every field and escapes embedded quotes so
  // a comma/quote/newline inside a name or message (e.g. "This is a test")
  // can't corrupt the column structure when opened in Excel/Brevo's
  // importer. Triggers a real browser download via a throwaway <a> — safe
  // here since this is the actual production admin page, not a sandboxed
  // preview that blocks script-driven downloads.

  async function handleTransformationPhotosUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (!files.length || !user) return;
    setUploadingTransformationPhotos(true);
    try {
      const urls: string[] = [];
      for (const file of files) {
        urls.push(await uploadVideo(storageProvider, user, file, 'branding'));
      }
      setLandingForm(f => ({
        ...f,
        transformationPhotos: [...(f.transformationPhotos ?? []), ...urls.map((imageUrl) => ({ imageUrl, caption: '' }))],
      }));
      toast.success(`${urls.length} photo${urls.length > 1 ? 's' : ''} uploaded — click Save Landing Page below to publish`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`Failed to upload photos: ${msg}`, { duration: 6000 });
    } finally {
      setUploadingTransformationPhotos(false);
      e.target.value = '';
    }
  }

  async function handleSaveLanding() {
    setSavingLanding(true);
    try {
      await setSystemConfig({ landingPage: landingForm });
      toast.success('Landing page saved');
    } catch { toast.error('Failed to save landing page'); }
    finally { setSavingLanding(false); }
  }

  function handleResetLanding() {
    if (!confirm('Reset the landing page to the default copy? This discards your customizations (until you save again).')) return;
    setLandingForm(DEFAULT_LANDING_CONFIG);
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUploadingLogo(true);
    try {
      const url = await uploadVideo(storageProvider, user, file, 'branding');
      setSettingsForm(s => ({ ...s, logoUrl: url }));
      await setSystemConfig({ logoUrl: url });
      toast.success('Logo uploaded');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`Failed to upload logo: ${msg}`, { duration: 6000 });
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  }

  async function handleFaviconUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUploadingFavicon(true);
    try {
      const url = await uploadVideo(storageProvider, user, file, 'branding');
      setSettingsForm(s => ({ ...s, faviconUrl: url }));
      await setSystemConfig({ faviconUrl: url });
      toast.success('Favicon uploaded');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`Failed to upload favicon: ${msg}`, { duration: 6000 });
    } finally {
      setUploadingFavicon(false);
      e.target.value = '';
    }
  }

  async function handleGreetingVideoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUploadingGreetingVideo(true);
    try {
      const url = await uploadVideo(storageProvider, user, file, 'branding');
      setSettingsForm(s => ({ ...s, videoGreetingUrl: url }));
      toast.success('Video uploaded — click Save Configuration below to publish it');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`Failed to upload video: ${msg}`, { duration: 6000 });
    } finally {
      setUploadingGreetingVideo(false);
      e.target.value = '';
    }
  }

  async function handleHeroImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUploadingHeroImage(true);
    try {
      const url = await uploadVideo(storageProvider, user, file, 'branding');
      setLandingForm(f => ({ ...f, heroImageUrl: url }));
      toast.success('Hero image uploaded — click Save Landing Page below to publish it');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`Failed to upload hero image: ${msg}`, { duration: 6000 });
    } finally {
      setUploadingHeroImage(false);
      e.target.value = '';
    }
  }

  async function handleDemoVideoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUploadingDemoVideo(true);
    try {
      const url = await uploadVideo(storageProvider, user, file, 'branding');
      setLandingForm(f => ({ ...f, heroDemoVideoUrl: url }));
      toast.success('Demo video uploaded — click Save Landing Page below to publish it');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`Failed to upload demo video: ${msg}`, { duration: 6000 });
    } finally {
      setUploadingDemoVideo(false);
      e.target.value = '';
    }
  }

  async function handleB2bHeroImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUploadingB2bHero(true);
    try {
      const url = await uploadVideo(storageProvider, user, file, 'branding');
      setB2bForm(f => ({ ...f, heroImageUrl: url }));
      toast.success('Hero image uploaded — click Save below to publish it');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`Failed to upload hero image: ${msg}`, { duration: 6000 });
    } finally {
      setUploadingB2bHero(false);
      e.target.value = '';
    }
  }

  async function handleB2bVideoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUploadingB2bVideo(true);
    try {
      const url = await uploadVideo(storageProvider, user, file, 'branding');
      setB2bForm(f => ({ ...f, heroDemoVideoUrl: url }));
      toast.success('Demo video uploaded — click Save below to publish it');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`Failed to upload demo video: ${msg}`, { duration: 6000 });
    } finally {
      setUploadingB2bVideo(false);
      e.target.value = '';
    }
  }

  async function handleSaveB2b() {
    setSavingB2b(true);
    try {
      await setSystemConfig({ b2bLandingPage: b2bForm });
      toast.success('B2B landing page saved');
    } catch {
      toast.error('Failed to save — try again');
    } finally {
      setSavingB2b(false);
    }
  }

  async function handleScreenshotsUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (!files.length || !user) return;
    setUploadingScreenshots(true);
    try {
      // Sequential, not Promise.all — real device screenshots run several
      // MB each, so uploading a handful at once competes for the same
      // upload bandwidth and tends to time out on slower connections.
      const urls: string[] = [];
      for (const file of files) {
        urls.push(await uploadVideo(storageProvider, user, file, 'branding'));
      }
      setLandingForm(f => ({ ...f, screenshotUrls: [...(f.screenshotUrls ?? []), ...urls] }));
      toast.success(`${urls.length} screenshot${urls.length > 1 ? 's' : ''} uploaded — click Save Landing Page below to publish`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`Failed to upload screenshots: ${msg}`, { duration: 6000 });
    } finally {
      setUploadingScreenshots(false);
      e.target.value = '';
    }
  }

  async function handleSaveLegal() {
    setSavingLegal(true);
    try {
      await setSystemConfig(legalForm);
      toast.success('Legal pages saved');
    } catch { toast.error('Failed to save legal pages'); }
    finally { setSavingLegal(false); }
  }

  async function handleRunBackup() {
    if (!user) return;
    setRunningBackup(true);
    try {
      const token = await getIdToken(user);
      const res = await fetch('/api/admin/backup', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Backup failed');
      setLastBackupResult(data);
      toast.success('Backup complete');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Backup failed');
    } finally {
      setRunningBackup(false);
    }
  }

  const stripeConfigured = secretStatuses.find(s => s.key === 'STRIPE_SECRET_KEY')?.configured ?? false;
  // NB: a document with no `role` field passes this (undefined !== 'admin'),
  // so roleless accounts are listed as clients — which is what you want, and
  // is why this is a JS filter rather than a Firestore `where('role','!=')`
  // query, which would silently drop every document missing the field.
  const clients = users.filter(u => u.role !== 'admin');
  const adminCount = users.length - clients.length;
  // What the LIST shows, which is not the same as `clients` above. `clients`
  // stays non-admin because it drives the CSV export and the broadcast
  // notification target — a marketing push should not go to staff accounts.
  // The list itself defaults to showing everyone: hiding admin accounts meant
  // half of this deployment's users were invisible AND unmanageable here (you
  // cannot delete or demote a row that never renders), which is how an admin
  // document with no Auth account behind it sat unnoticed from June.
  // `clients` (non-admin) is the default view and also drives the CSV export
  // and the broadcast notification target — a marketing push should never go
  // to staff accounts, whatever this filter is set to.
  const byRole = clientRoleFilter === 'all' ? users
    : clientRoleFilter === 'admins' ? users.filter(u => u.role === 'admin')
    : clients;
  // Substring, case-insensitive, over what is loaded. Deliberately looser than
  // the prefix query the shell's search runs against Firestore: that one has to
  // be a range scan over the whole collection, this one is a filter over a few
  // hundred records already in memory.
  const clientQueryTrimmed = clientQuery.trim().toLowerCase();
  const listedUsers = clientQueryTrimmed
    ? byRole.filter((u) =>
        (u.displayName ?? '').toLowerCase().includes(clientQueryTrimmed) ||
        (u.email ?? '').toLowerCase().includes(clientQueryTrimmed))
    : byRole;
  const clientsTotalPages = Math.max(1, Math.ceil(listedUsers.length / clientsPerPage));
  // Clamp rather than reset: changing page size or banning the last user on
  // page 9 should land somewhere real, not on an empty page.
  const clientsPageSafe = Math.min(clientsPage, clientsTotalPages);
  const pagedClients = listedUsers.slice((clientsPageSafe - 1) * clientsPerPage, clientsPageSafe * clientsPerPage);
  const accessTotalPages = Math.max(1, Math.ceil(clients.length / accessPerPage));
  const accessPageSafe = Math.min(accessPage, accessTotalPages);
  const pagedAccess = clients.slice((accessPageSafe - 1) * accessPerPage, accessPageSafe * accessPerPage);
  const trainers = users.filter(u => u.role === 'trainer');
  // Who can coach a 1:1 client: trainers, and admins who coach themselves.
  const coaches = users.filter(u => u.role === 'trainer' || u.role === 'admin');

  // Exports the currently-loaded client list as a CSV — client-side only,
  // no new API surface, since the admin panel already has this exact data
  // loaded for the Clients tab. Quotes every field and escapes embedded
  // quotes so a comma or quote in someone's name can't corrupt the file.
  function handleExportClientsCsv() {
    // Routed through the shared downloadCsv helper rather than a local
    // escaper: the formula-injection guard (a leading =, +, - or @ executes
    // as a formula in Excel/Sheets even inside quotes) lived only in
    // downloadCsv, so this exporter — which writes fully attacker-controlled
    // displayName/email from anyone who can sign up — was still vulnerable.
    downloadCsv(
      `clients-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Name', 'Email', 'Fitness Goal', 'Experience', 'Membership Status', 'Total Workouts', 'Streak', 'Joined'],
      clients.map((u) => {
        const uu = u as UserData & { membership?: { status?: string } };
        const joined = (u.createdAt as { toDate?: () => Date } | undefined)?.toDate?.();
        return [
          u.displayName || '',
          u.email || '',
          u.fitnessGoal || '',
          u.experience || '',
          uu.membership?.status || 'none',
          u.statsCache?.totalWorkouts ?? u.stats?.totalWorkouts ?? 0,
          u.statsCache?.streak ?? 0,
          joined ? joined.toLocaleDateString('en-US') : '',
        ];
      }),
    );
  }

  const exSearchQueryLower = exSearchQuery.trim().toLowerCase();
  const filteredExerciseLibrary = exerciseLibrary
    .filter(ex => !exSearchQueryLower ||
      ex.name.toLowerCase().includes(exSearchQueryLower) ||
      ex.aliases.some(a => a.toLowerCase().includes(exSearchQueryLower))
    )
    .filter(ex => {
      if (!exCategoryFilter) return true;
      if (exCategoryFilter === '__uncategorized__') return ex.muscleGroups.length === 0;
      // Not a muscle group — the storage filter reuses this control so the
      // "which of these do I still have to re-upload" list is one tap away.
      if (exCategoryFilter === '__firebase__') return storageHostOf(ex.videoUrl) === 'firebase';
      return ex.muscleGroups.includes(exCategoryFilter);
    });

  // Files still on Firebase Storage. Every one of these needs re-uploading to
  // R2: Firebase bills egress per GB, and the clips stop serving entirely the
  // moment that project's billing account lapses — which is exactly what took
  // the demo videos down. R2 has no egress charge and no such coupling.
  const firebaseHostedCount = exerciseLibrary.filter(ex => storageHostOf(ex.videoUrl) === 'firebase').length;

  // Live per-category counts so curating a messy library is actually
  // possible — e.g. a "Cardio" chip showing 40 exercises when only 5 are
  // real cardio moves is the exact signal that those 35 are miscategorized.
  const exCategoryCounts: Record<string, number> = {};
  for (const cat of muscleCategories) {
    exCategoryCounts[cat] = exerciseLibrary.filter(ex => ex.muscleGroups.includes(cat)).length;
  }
  const uncategorizedCount = exerciseLibrary.filter(ex => ex.muscleGroups.length === 0).length;

  // The tab list and grouping moved to components/admin/nav.ts so the
  // Programs routes, which are their own pages, can render the same rail.
  const byId = ADMIN_TAB_BY_ID;
  const GROUPS = adminGroups({ support: unresolvedSupport });

  const TAB_SUBTITLE: Partial<Record<Tab, string>> = {
    overview: new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }),
    clients: `${clients.length} client${clients.length !== 1 ? 's' : ''}${adminCount > 0 ? ` · ${adminCount} admin${adminCount !== 1 ? 's' : ''}` : ''}`,
    analytics: 'Traffic and security, from Cloudflare',
    membership: 'Plans, trial and what each plan unlocks',
  };

  return (
    <AdminShell
      groups={GROUPS}
      active={tab}
      onSelect={(id) => { const route = ADMIN_ROUTE_TABS[id]; if (route) router.push(route); else setTab(id as Tab); }}
      title={byId[tab].label}
      subtitle={TAB_SUBTITLE[tab]}
      trial={tenant?.stripe?.subscriptionStatus === 'trialing'}
    >
    <div className="space-y-5 max-w-[1180px]">
      {/* ── Restore ──────────────────────────────────────────────────────────── */}
      {tab === 'restore' && <RestorePanel />}

      {/* ── Overview ─────────────────────────────────────────────────────────── */}
      {tab === 'overview' && (
        <div className="space-y-4">
          <OverviewDash />
          <AiBalancePanel onSetup={() => setTab('integrations')} />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
            {/* The real total from the count aggregation when we have it —
                the loaded list is capped, so users.length would under-report
                past one page. Labelled "Users", not "Clients": countUsers()
                aggregates the whole users collection, admins included, while
                the Clients tab lists only non-admins. */}
            <StatTile label="Users" value={totalUsers ?? users.length} loading={overviewLoading}
              caption={adminCount > 0 ? `${clients.length} clients · ${adminCount} admin${adminCount !== 1 ? 's' : ''}` : 'all accounts'} />
            <StatTile label="Programs" value={programCount} loading={overviewLoading} caption="published in the library" />
            <StatTile label="Workouts today" value={workoutsToday} loading={overviewLoading}
              caption={`as of ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`} />
            <Card className="p-4 lg:p-5 flex flex-col gap-2 min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-text-secondary">System</span>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-[22px] font-extrabold text-white leading-none">Healthy</p>
                <Pill tone="ok">All checks pass</Pill>
              </div>
              <p className="text-xs text-text-tertiary">Auth, database and payments reachable</p>
            </Card>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 lg:gap-4">
            <Panel title="Payment processing" icon={CreditCard}
              action={stripeConfigured ? <Pill tone="ok">Live</Pill> : <Pill tone="muted">Not set up</Pill>}>
              <div className="divide-y divide-white/8">
                <div className="flex items-center justify-between h-11 text-[13px]">
                  <span className="text-text-secondary">Stripe</span>
                  <span className={`font-semibold ${stripeConfigured ? 'text-white' : 'text-text-tertiary'}`}>{stripeConfigured ? 'Connected' : 'Not configured'}</span>
                </div>
                <div className="flex items-center justify-between h-11 text-[13px]">
                  <span className="text-text-secondary">Billing for</span>
                  <span className="font-semibold text-white">Memberships · Programs · Coaching</span>
                </div>
              </div>
              {!stripeConfigured && (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-text-secondary">Add your Stripe secret key under Integrations to enable billing.</p>
                  <Button size="sm" variant="ghost" onClick={() => setTab('integrations')}>Set up</Button>
                </div>
              )}
            </Panel>

            {config && (
              <Panel title="System configuration" icon={Settings}>
                <div className="grid grid-cols-2 gap-2">
                  <KV k="App name" v={config.appName as string} />
                  <KV k="Trainer" v={config.trainerName as string} />
                  <KV k="OpenAI model" v={config.openaiModel as string} />
                  <KV k="Stripe" v={config.stripePublishableKey ? 'Configured' : 'Not set'} />
                </div>
              </Panel>
            )}

            <Panel highlight className="md:col-span-2 xl:col-span-1 justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-accent">Program builder</p>
                <p className="text-base font-bold text-white mt-1.5">Write a new program from a brief</p>
                <p className="text-[13px] text-text-secondary mt-1.5 leading-relaxed">
                  Describe it in plain text and get a complete weekly schedule with exercises, sets, reps, RPE and rest — reviewed and edited by you before it goes live.
                </p>
              </div>
              <div className="flex gap-2 flex-wrap">
                <Button onClick={() => router.push('/admin/programs/builder')}><Sparkles className="w-4 h-4" /> Open builder</Button>
                <Button variant="secondary" onClick={() => router.push('/admin/programs')}>All programs</Button>
              </div>
            </Panel>
          </div>
        </div>
      )}

      {/* ── Programs ──────────────────────────────────────────────────────────── */}
      {tab === 'programs' && (
        <div className="space-y-4">
          <Panel highlight className="justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-accent">Program builder</p>
              <p className="text-base font-bold text-white mt-1.5">Write a new program from a brief</p>
              <p className="text-[13px] text-text-secondary mt-1.5 leading-relaxed max-w-2xl">
                Describe it in plain text and get a complete weekly schedule with exercises, sets, reps, RPE and rest times. You review and edit everything before it is published.
              </p>
            </div>
            <div className="flex gap-2 flex-wrap">
              <Button onClick={() => router.push('/admin/programs/builder')}><Sparkles className="w-4 h-4" /> Create with the builder</Button>
              <Button variant="secondary" onClick={() => router.push('/admin/programs')}>View all programs</Button>
            </div>
          </Panel>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 lg:gap-4">
            <Card className="p-4 lg:p-5 flex items-center gap-3.5 hover:border-accent/30 transition-colors cursor-pointer card-float" onClick={() => router.push('/admin/programs')}>
              <div className="w-11 h-11 rounded-2xl bg-accent-muted flex items-center justify-center flex-shrink-0"><Dumbbell className="w-5 h-5 text-accent" strokeWidth={1.75} /></div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-white">Program library</p>
                <p className="text-xs text-text-secondary mt-0.5">{programCount} published · edit, hide, reorder, assign</p>
              </div>
              <ChevronRight className="w-4 h-4 text-text-tertiary" />
            </Card>
            <Card className="p-4 lg:p-5 flex items-center gap-3.5 hover:border-accent/30 transition-colors cursor-pointer card-float" onClick={() => setTab('library')}>
              <div className="w-11 h-11 rounded-2xl bg-accent-muted flex items-center justify-center flex-shrink-0"><Video className="w-5 h-5 text-accent" strokeWidth={1.75} /></div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-white">Exercise library</p>
                <p className="text-xs text-text-secondary mt-0.5">{exerciseLibrary.length} clips · demo videos every program draws from</p>
              </div>
              <ChevronRight className="w-4 h-4 text-text-tertiary" />
            </Card>
          </div>
        </div>
      )}

      {/* ── Clients ───────────────────────────────────────────────────────────── */}
      {tab === 'clients' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
            <StatTile label="Total users" value={totalUsers ?? users.length} caption="every account, admins included" />
            <StatTile label="Clients" value={clients.length} caption="non-staff accounts loaded" />
            <StatTile label="Admins" value={adminCount} caption="staff with full access" />
            <StatTile label="Loaded" value={`${users.length}${totalUsers !== null ? ` / ${totalUsers}` : ''}`}
              caption={totalUsers !== null && users.length < totalUsers ? 'more available below' : 'everything is loaded'} />
          </div>
          {/* Stacks on a phone. All three of these — the count, a three-way
              filter and Export CSV — used to share one flex row with no wrap
              rules, so at 400px the count broke across two lines and collided
              with the segmented control. Row only from sm: up, where there is
              actually width for it. */}
          {/* The tab had every filter except the one an admin reaches for
              first: a name. Also the landing spot for the shell's search. */}
          <div className="relative">
            <Search className="w-4 h-4 text-text-tertiary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={clientQuery}
              onChange={(e) => { setClientQuery(e.target.value); setClientsPage(1); }}
              placeholder="Filter loaded clients by name or email"
              className="w-full h-10 bg-surface border border-white/10 rounded-xl pl-9 pr-9 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50"
            />
            {clientQuery && (
              <button
                onClick={() => { setClientQuery(''); setClientsPage(1); }}
                aria-label="Clear filter"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-text-tertiary hover:text-white hover:bg-white/5"
              >
                <XIcon className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            {/* Says what is LOADED, not what exists — the read is capped, and a
                count that quietly means "the first 500" is how an admin ends
                up believing a client vanished. */}
            <p className="text-text-secondary text-sm whitespace-nowrap">
              {clients.length} client{clients.length !== 1 ? 's' : ''}
              {adminCount > 0 && <> · {adminCount} admin{adminCount !== 1 ? 's' : ''}</>}
              {totalUsers !== null && totalUsers > users.length && (
                <span className="text-text-tertiary"> · {users.length} loaded of {totalUsers}</span>
              )}
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              {/* Staff accounts are the ones you most need to be able to find
                  and revoke, so there is a direct filter for them rather than
                  leaving them mixed into a long list. */}
              {adminCount > 0 && (
                <div className="flex rounded-lg border border-white/10 overflow-hidden flex-1 sm:flex-none">
                  {([
                    ['all', `All (${users.length})`],
                    ['clients', `Clients (${clients.length})`],
                    ['admins', `Admins (${adminCount})`],
                  ] as const).map(([id, label]) => (
                    <button
                      key={id}
                      onClick={() => { setClientRoleFilter(id); setClientsPage(1); }}
                      aria-pressed={clientRoleFilter === id}
                      className={`flex-1 sm:flex-none px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                        clientRoleFilter === id ? 'bg-accent text-black' : 'text-text-secondary hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {listedUsers.length > clientsPerPage && (
                <select
                  aria-label="Clients per page"
                  value={clientsPerPage}
                  onChange={(e) => { setClientsPerPage(Number(e.target.value)); setClientsPage(1); }}
                  className="bg-surface border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-accent/50"
                >
                  {[20, 50, 100].map((n) => <option key={n} value={n}>{n} / page</option>)}
                </select>
              )}
              {clients.length > 0 && (
                <Button size="sm" variant="ghost" onClick={handleExportClientsCsv} className="whitespace-nowrap">
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </Button>
              )}
            </div>
          </div>
          {clientsLoading ? (
            <div className="space-y-2">{[1,2,3].map(i => <Skeleton key={i} className="h-20 rounded-xl" />)}</div>
          ) : listedUsers.length === 0 ? (
            <Card className="p-8 text-center">
              <Users className="w-8 h-8 text-text-tertiary mx-auto mb-2" />
              <p className="text-text-secondary text-sm">No clients yet.</p>
            </Card>
          ) : (
            <div className="space-y-2">
              {pagedClients.map((u) => (
                <Card key={u.id} className={`p-4 ${u.banned ? 'border-danger/30 opacity-70' : ''}`}>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-accent-muted flex items-center justify-center text-accent text-sm font-bold flex-shrink-0">
                        {u.displayName?.[0]?.toUpperCase() || '?'}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-medium text-white truncate">{u.displayName || 'Unknown'}</p>
                          {u.banned && <Badge variant="danger">Banned</Badge>}
                          {/* Staff are visible in this list now, so they have
                              to be distinguishable at a glance — an account
                              that bypasses every security rule should never
                              look like an ordinary signup. */}
                          {u.role === 'admin' && <Badge variant="accent">Admin</Badge>}
                          {u.id === user?.uid && <Badge variant="muted">You</Badge>}
                          {u.role === 'trainer' && <Badge variant="muted">Trainer</Badge>}
                        </div>
                        <p className="text-xs text-text-secondary truncate">{u.email}</p>
                        <p className="text-xs text-text-tertiary mt-0.5">Last login: {formatLastLogin(u.lastLoginAt)}</p>
                        {/* Where the account stands with money: see lib/accountStatus. Staff are not customers. */}
                        {u.role !== 'admin' && (() => {
                          const st = accountStatus(u as unknown as AccountStatusInput);
                          const tone = { good: 'text-green-400 border-green-400/40', trial: 'text-accent border-accent/40', granted: 'text-sky-300 border-sky-300/40', warn: 'text-amber-300 border-amber-300/40', muted: 'text-text-secondary border-white/15' }[st.tone];
                          return (
                            <p className="text-xs mt-1 flex items-center gap-2 flex-wrap">
                              <span className={`font-semibold border rounded px-1.5 py-0.5 ${tone}`}>{st.label}</span>
                              <span className="text-text-tertiary">{st.detail}</span>
                            </p>
                          );
                        })()}
                        {u.activeProgram && (
                          <p className="text-xs text-text-tertiary mt-0.5">
                            {u.activeProgram.programName} · {u.activeProgram.totalWorkouts ? `${u.activeProgram.completedWorkouts}/${u.activeProgram.totalWorkouts}` : u.activeProgram.completedWorkouts} sessions
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 flex-wrap justify-end border-t border-white/5 pt-2 sm:border-0 sm:pt-0 flex-shrink-0">
                      <button
                        onClick={() => setProfileDetailUser(u)}
                        title="View Profile & Health Info"
                        className="p-2 rounded-lg hover:bg-white/5 transition-colors text-text-secondary hover:text-white"
                      >
                        <User className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => startConversation(u)}
                        title="Message"
                        className="p-2 rounded-lg hover:bg-white/5 transition-colors text-text-secondary hover:text-accent"
                      >
                        <MessageSquare className="w-4 h-4" />
                      </button>
                                      <button
                        onClick={() => router.push('/admin/programs')}
                        title="Assign Program"
                        className="p-2 rounded-lg hover:bg-white/5 transition-colors text-text-secondary hover:text-white"
                      >
                        <Dumbbell className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => openNutritionModal(u)}
                        title="AI Nutrition Plan"
                        className="p-2 rounded-lg hover:bg-white/5 transition-colors text-text-secondary hover:text-green-400"
                      >
                        <Apple className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => openGoalModal(u)}
                        title="Set Goal"
                        className="p-2 rounded-lg hover:bg-white/5 transition-colors text-text-secondary hover:text-accent"
                      >
                        <Target className="w-4 h-4" />
                      </button>
                      {/* Both ban-user and delete-user already refuse to act on
                          the caller's own uid server-side. Hiding the buttons
                          means you get that answer before a confirm dialog
                          rather than as an error after it — this list shows
                          your own admin row now, so the misclick is newly
                          reachable. */}
                      {u.id !== user?.uid && (
                      <button
                        onClick={() => handleMuteToggle(u)}
                        disabled={mutingUser === u.id}
                        title={muteActive(u) ? 'Unmute in channels' : 'Mute in channels'}
                        className={`p-2 rounded-lg transition-colors ${muteActive(u) ? 'hover:bg-green-400/10 text-yellow-400' : 'hover:bg-white/5 text-text-secondary hover:text-white'}`}
                      >
                        {muteActive(u) ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                      </button>
                      )}
                      {u.id !== user?.uid && (
                      <button
                        onClick={() => handleBanToggle(u)}
                        disabled={banningUser === u.id}
                        title={u.banned ? 'Unban' : 'Ban'}
                        className={`p-2 rounded-lg transition-colors ${u.banned ? 'hover:bg-green-400/10 text-green-400' : 'hover:bg-danger/10 text-text-secondary hover:text-danger'}`}
                      >
                        {u.banned ? <UserCheck className="w-4 h-4" /> : <Ban className="w-4 h-4" />}
                      </button>
                      )}
                      {u.id !== user?.uid && (
                      <button
                        onClick={() => handleDeleteUser(u)}
                        title="Delete user"
                        className="p-2 rounded-lg hover:bg-danger/10 text-text-secondary hover:text-danger transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      )}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
          {clientsTotalPages > 1 && (
            <div className="flex items-center justify-between gap-3 pt-1">
              <Button
                size="sm"
                variant="ghost"
                disabled={clientsPageSafe <= 1}
                onClick={() => setClientsPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <p className="text-xs text-text-secondary">
                Page {clientsPageSafe} of {clientsTotalPages}
                <span className="text-text-tertiary">
                  {' '}· showing {(clientsPageSafe - 1) * clientsPerPage + 1}–{Math.min(clientsPageSafe * clientsPerPage, listedUsers.length)}
                </span>
              </p>
              <Button
                size="sm"
                variant="ghost"
                disabled={clientsPageSafe >= clientsTotalPages}
                onClick={() => setClientsPage((p) => Math.min(clientsTotalPages, p + 1))}
              >
                Next
              </Button>
            </div>
          )}
          {totalUsers !== null && users.length < totalUsers && (
            <Button
              fullWidth
              variant="secondary"
              onClick={loadMoreUsers}
              loading={loadingMoreUsers}
            >
              Load more clients ({totalUsers - users.length} not loaded)
            </Button>
          )}
        </div>
      )}

      {/* ── Messages ─────────────────────────────────────────────────────────── */}
      {tab === 'messages' && (
        <div>
          {activeConv ? (
            <Card className="p-4 lg:p-5 flex flex-col h-[70vh]">
              <div className="flex items-center gap-3 pb-3 border-b border-white/8 mb-3">
                <button onClick={() => setActiveConv(null)} className="p-1.5 rounded-lg hover:bg-white/5 text-text-secondary hover:text-white">
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div>
                  <p className="text-sm font-bold text-white">{activeConv.userDisplayName}</p>
                  <p className="text-xs text-text-secondary">{activeConv.userEmail}</p>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                {msgLoading ? (
                  <div className="space-y-2">{[1,2,3].map(i => <Skeleton key={i} className="h-10 rounded-xl" />)}</div>
                ) : messages.length === 0 ? (
                  <p className="text-center text-text-tertiary text-sm py-8">No messages yet. Say hello!</p>
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className={`flex ${m.isFromAdmin ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[75%] rounded-2xl px-4 py-2.5 ${m.isFromAdmin ? 'bg-accent text-black' : 'bg-surface-elevated text-white'}`}>
                        <p className="text-sm">{m.content}</p>
                      </div>
                    </div>
                  ))
                )}
                <div ref={messagesEndRef} />
              </div>
              <div className="flex gap-2 pt-3 border-t border-white/8 mt-3">
                <input
                  value={msgText}
                  onChange={e => setMsgText(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && !e.shiftKey && handleSendMessage()}
                  placeholder="Type a message…"
                  className="flex-1 bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50"
                />
                <Button onClick={handleSendMessage} loading={sendingMsg} disabled={!msgText.trim()}>
                  <Send className="w-4 h-4" />
                </Button>
              </div>
            </Card>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-text-secondary text-sm">{conversations.length} conversation{conversations.length !== 1 ? 's' : ''}</p>
                <Button size="sm" variant="ghost" onClick={() => setTab('clients')}>
                  Start new (via Clients tab)
                </Button>
              </div>
              {convsLoading ? (
                <div className="space-y-2">{[1,2,3].map(i => <Skeleton key={i} className="h-16 rounded-xl" />)}</div>
              ) : conversations.length === 0 ? (
                <Card className="p-8 text-center">
                  <MessageSquare className="w-8 h-8 text-text-tertiary mx-auto mb-2" />
                  <p className="text-text-secondary text-sm">No conversations yet.</p>
                  <p className="text-text-tertiary text-xs mt-1">Go to the Clients tab and click the message icon to start a DM.</p>
                </Card>
              ) : (
                <div className="space-y-2">
                  {conversations.map((conv) => (
                    <Card
                      key={conv.id}
                      className={`p-4 transition-colors ${conv.unreadByAdmin ? 'border-accent/40' : ''}`}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className="w-9 h-9 rounded-full bg-accent-muted flex items-center justify-center text-accent text-sm font-bold flex-shrink-0 cursor-pointer"
                          onClick={() => openConversation(conv)}
                        >
                          {conv.userDisplayName?.[0]?.toUpperCase() || '?'}
                        </div>
                        <div className="flex-1 min-w-0 cursor-pointer" onClick={() => openConversation(conv)}>
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-medium text-foreground">{conv.userDisplayName}</p>
                            {conv.unreadByAdmin && <span className="w-2 h-2 rounded-full bg-accent flex-shrink-0" />}
                          </div>
                          <p className="text-xs text-text-secondary truncate">{conv.lastMessage || 'No messages yet'}</p>
                        </div>
                        <button
                          onClick={async (e) => {
                            e.stopPropagation();
                            if (!confirm(`Delete conversation with ${conv.userDisplayName}? This cannot be undone.`)) return;
                            try {
                              await deleteConversation(conv.id);
                              setConversations(cs => cs.filter(c => c.id !== conv.id));
                              toast.success('Conversation deleted');
                            } catch {
                              toast.error('Failed to delete conversation');
                            }
                          }}
                          className="p-2 rounded-lg text-text-tertiary hover:text-danger hover:bg-danger/10 transition-colors flex-shrink-0"
                          title="Delete conversation"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </Card>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── Community ────────────────────────────────────────────────────────── */}
      {tab === 'community' && (
        <div className="space-y-4">
          <Card
            className="p-4 lg:p-5 flex items-center gap-3.5 hover:border-accent/30 transition-colors cursor-pointer card-float"
            onClick={() => router.push('/admin/challenges')}
          >
            <div className="w-11 h-11 rounded-2xl bg-accent-muted flex items-center justify-center flex-shrink-0">
              <Flame className="w-5 h-5 text-accent" strokeWidth={1.75} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-white">Challenges</p>
              <p className="text-xs text-text-secondary mt-0.5">Create challenges, set them live, verify results</p>
            </div>
            <ChevronRight className="w-4 h-4 text-text-tertiary" />
          </Card>
          <Card
            className="p-4 lg:p-5 flex items-center gap-3.5 hover:border-accent/30 transition-colors cursor-pointer card-float"
            onClick={() => router.push('/admin/breathing')}
          >
            <div className="w-11 h-11 rounded-2xl bg-accent-muted flex items-center justify-center flex-shrink-0">
              <Sparkles className="w-5 h-5 text-accent" strokeWidth={1.75} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-white">Breathing soundtracks</p>
              <p className="text-xs text-text-secondary mt-0.5">Upload songs members can choose for a breathing session</p>
            </div>
            <ChevronRight className="w-4 h-4 text-text-tertiary" />
          </Card>
          <Card
            className="p-4 lg:p-5 flex items-center gap-3.5 hover:border-accent/30 transition-colors cursor-pointer card-float"
            onClick={() => router.push('/admin/reports')}
          >
            <div className="w-11 h-11 rounded-2xl bg-accent-muted flex items-center justify-center flex-shrink-0">
              <Flag className="w-5 h-5 text-accent" strokeWidth={1.75} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-white">Reports</p>
              <p className="text-xs text-text-secondary mt-0.5">Posts and replies members reported. Remove or dismiss</p>
            </div>
            <ChevronRight className="w-4 h-4 text-text-tertiary" />
          </Card>
          <Card
            className="p-4 lg:p-5 flex items-center gap-3.5 hover:border-accent/30 transition-colors cursor-pointer card-float"
            onClick={() => router.push('/admin/strength')}
          >
            <div className="w-11 h-11 rounded-2xl bg-accent-muted flex items-center justify-center flex-shrink-0">
              <Trophy className="w-5 h-5 text-accent" strokeWidth={1.75} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-white">Strength ranks</p>
              <p className="text-xs text-text-secondary mt-0.5">Standards, rank names, data volume, flagged lifts</p>
            </div>
            <ChevronRight className="w-4 h-4 text-text-tertiary" />
          </Card>
          <Card
            className="p-4 lg:p-5 flex items-center gap-3.5 hover:border-accent/30 transition-colors cursor-pointer card-float"
            onClick={() => router.push('/admin/pr-review')}
          >
            <div className="w-11 h-11 rounded-2xl bg-accent-muted flex items-center justify-center flex-shrink-0">
              <Trophy className="w-5 h-5 text-accent" strokeWidth={1.75} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-white">PR wall</p>
              <p className="text-xs text-text-secondary mt-0.5">
                {prWallReview ? 'New posts wait for you before they show' : 'Posts go live at once. Open to remove one or give a Verified badge'}
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-text-tertiary" />
          </Card>
          <Card className="p-4 lg:p-5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">Review PRs before they show</p>
              <p className="text-xs text-text-secondary mt-0.5">Off: members post straight to the wall. On: every new PR waits in the review queue.</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={prWallReview}
              disabled={savingPrReview}
              onClick={handleTogglePrReview}
              className={`w-11 h-6 rounded-full transition-colors relative flex-shrink-0 disabled:opacity-60 ${prWallReview ? 'bg-accent' : 'bg-surface-elevated'}`}
            >
              <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${prWallReview ? 'left-6' : 'left-1'}`} />
            </button>
          </Card>

          {channels.some((c) => c.kind === 'ideas') && <IdeasPanel channels={channels} />}

          <div className="flex items-center justify-between gap-3">
            <p className="text-text-secondary text-sm min-w-0">{channels.length} channel{channels.length !== 1 ? 's' : ''} · shown in this order</p>
            <Button size="sm" className="whitespace-nowrap flex-shrink-0" onClick={() => { setEditingChannel(null); setChannelForm({ name: '', description: '', emoji: '', photoUploadEnabled: true, videoUploadEnabled: false, maxMediaPerPost: 1, slowModeDays: 0, allowUserPosts: true, kind: 'chat' }); setShowChannelForm(true); }}>
              <Plus className="w-4 h-4" /> New Channel
            </Button>
          </div>

          {showChannelForm && !editingChannel && (
            <Card className="p-5 space-y-3 border-accent/30">
              {renderChannelForm()}
            </Card>
          )}

          {channelsLoading ? (
            <div className="space-y-2">{[1,2,3].map(i => <Skeleton key={i} className="h-16 rounded-xl" />)}</div>
          ) : channels.length === 0 && !showChannelForm ? (
            <Card className="p-8 text-center">
              <p className="text-white font-bold">No channels yet</p>
              <p className="text-text-secondary text-sm mt-1">Create a channel for your community.</p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 lg:gap-4">
              {channels.map(ch => (
                editingChannel?.id === ch.id && showChannelForm ? (
                  <Card key={ch.id} className="md:col-span-2 p-5 space-y-3 border-accent/30">
                    {renderChannelForm()}
                  </Card>
                ) : (
                <Card key={ch.id} className="p-4 lg:p-5 card-float">
                  {/* Phone-friendly: name and edit/delete on top, settings as chips,
                      ordering on its own row. */}
                  <div className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-2xl bg-accent-muted flex items-center justify-center text-lg flex-shrink-0">{ch.emoji || '#'}</span>
                    <p className="flex-1 min-w-0 truncate text-sm font-bold text-white"># {ch.name}</p>
                    <button onClick={() => startEditChannel(ch)} className="p-2 rounded-lg hover:bg-white/5 text-text-secondary hover:text-white transition-colors">
                        <Edit2 className="w-4 h-4" />
                      </button>
                    <button onClick={() => handleDeleteChannel(ch)} className="p-2 rounded-lg hover:bg-danger/10 text-text-secondary hover:text-danger transition-colors">
                        <Trash2 className="w-4 h-4" />
                      </button>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] text-text-tertiary">
                    <span className="whitespace-nowrap rounded-full px-2 py-0.5 bg-white/5">{ch.postCount} posts</span>
                    {ch.slowModeDays > 0 && <span className="whitespace-nowrap rounded-full px-2 py-0.5 bg-white/5">Slow: {ch.slowModeDays}d</span>}
                    {ch.photoUploadEnabled && <span className="whitespace-nowrap rounded-full px-2 py-0.5 bg-white/5">📷 photos</span>}
                    {ch.videoUploadEnabled && <span className="whitespace-nowrap rounded-full px-2 py-0.5 bg-white/5">🎬 clips</span>}
                    {(ch.maxMediaPerPost ?? 1) > 1 && <span className="whitespace-nowrap rounded-full px-2 py-0.5 bg-white/5">🖼 carousel ×{ch.maxMediaPerPost}</span>}
                    {ch.allowUserPosts === false && <span className="whitespace-nowrap rounded-full px-2 py-0.5 bg-white/5 text-yellow-400">📢 announcement-only</span>}
                    {ch.kind === 'ideas' && <span className="whitespace-nowrap rounded-full px-2 py-0.5 bg-white/5 text-accent">💡 ideas board</span>}
                  </div>
                  <div className="mt-2 flex items-center justify-end gap-0.5 border-t border-white/5 pt-2">
                    <span className="mr-auto text-[11px] text-text-tertiary">Order</span>
                    <button onClick={() => moveChannel(ch, 'top')} disabled={savingOrder || channels[0]?.id === ch.id} aria-label="Move to top" title="Move to top" className="p-2 rounded-lg hover:bg-white/5 text-text-tertiary hover:text-accent transition-colors disabled:opacity-25">
                        <ArrowUpToLine className="w-4 h-4" />
                      </button>
                    <button onClick={() => moveChannel(ch, 'up')} disabled={savingOrder || channels[0]?.id === ch.id} aria-label="Move up" title="Move up" className="p-2 rounded-lg hover:bg-white/5 text-text-tertiary hover:text-white transition-colors disabled:opacity-25">
                        <ArrowUp className="w-4 h-4" />
                      </button>
                    <button onClick={() => moveChannel(ch, 'down')} disabled={savingOrder || channels[channels.length - 1]?.id === ch.id} aria-label="Move down" title="Move down" className="p-2 rounded-lg hover:bg-white/5 text-text-tertiary hover:text-white transition-colors disabled:opacity-25">
                        <ArrowDown className="w-4 h-4" />
                      </button>
                  </div>
                </Card>
                )
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Notifications ────────────────────────────────────────────────────── */}
      {tab === 'notifications' && (
        <div className="space-y-5">
          {notifLoading ? (
            <div className="space-y-3">{[1,2,3].map(i => <Skeleton key={i} className="h-20 rounded-xl" />)}</div>
          ) : (
            <>
              {/* Loads its own data — the brief lives in Stripe-free territory
                  and has nothing to do with the notification config above. */}
              <DailyBriefPanel />

              {/* Manual push */}
              <Card className="p-4 lg:p-5 space-y-4">
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <Bell className="w-4 h-4 text-accent" /> Send Notification
                </h2>
                <div>
                  <label className="text-xs text-text-secondary mb-1 block">Recipient</label>
                  <select
                    value={manualNotif.target}
                    onChange={e => setManualNotif(m => ({ ...m, target: e.target.value }))}
                    className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-accent/50"
                  >
                    <option value="all">All clients ({clients.length})</option>
                    {clients.map(c => (
                      <option key={c.id} value={c.id}>{c.displayName || c.email}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-text-secondary mb-1 block">Title</label>
                  <Input
                    value={manualNotif.title}
                    onChange={e => setManualNotif(m => ({ ...m, title: e.target.value }))}
                    placeholder="e.g. New program available!"
                  />
                </div>
                <div>
                  <label className="text-xs text-text-secondary mb-1 block">Message</label>
                  <textarea
                    value={manualNotif.body}
                    onChange={e => setManualNotif(m => ({ ...m, body: e.target.value }))}
                    placeholder="Write your message…"
                    rows={3}
                    className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50 resize-none"
                  />
                </div>
                <Button
                  onClick={handleSendManualNotif}
                  loading={sendingNotif}
                  disabled={!manualNotif.title.trim() || !manualNotif.body.trim()}
                  fullWidth
                >
                  <Send className="w-4 h-4" /> Send Now
                </Button>
              </Card>

              {/* Auto-notification rules */}
              <Card className="p-4 lg:p-5 space-y-4">
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 text-accent" /> Auto-Notification Rules
                </h2>
                <p className="text-xs text-text-secondary">
                  These run automatically on the server every hour, and each member receives theirs at 8 AM in their own time zone.
                  One message a day at most: the motivational message only goes to members no other rule spoke to that day.
                </p>

                {[
                  { id: 'missed_workout', label: 'Missed Workout', desc: 'Remind members on a program who have stopped training. Backs off rather than nagging: day 1, then 2, 4 and 7 days apart, different words each time, and stops after 8. Resets when they train.', icon: Dumbbell, color: 'text-yellow-400' },
                  { id: 'streak_reminder', label: 'Streak Celebration', desc: 'Remind users with an active streak to keep going', icon: Flame, color: 'text-orange-400' },
                  { id: 'weekly_recap', label: 'Weekly Recap', desc: 'Monday push announcing the weekly coach report (workouts, volume, streak) — sent only to users who trained that week', icon: TrendingUp, color: 'text-blue-400' },
                ].map(({ id, label, desc, icon: Icon, color }) => (
                  <div key={id} className="flex items-start gap-3 py-1">
                    <div className="w-8 h-8 rounded-lg bg-surface-elevated flex items-center justify-center flex-shrink-0 mt-0.5">
                      <Icon className={`w-4 h-4 ${color}`} />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-medium text-white">{label}</p>
                      <p className="text-xs text-text-secondary mt-0.5">{desc}</p>
                    </div>
                    <button
                      onClick={() => setNotifConfig(c => ({ ...c, rules: { ...c.rules, [id]: !c.rules[id] } }))}
                      className={`w-11 h-6 rounded-full transition-colors relative flex-shrink-0 mt-1 ${notifConfig.rules[id] ? 'bg-accent' : 'bg-surface-elevated'}`}
                    >
                      <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${notifConfig.rules[id] ? 'left-6' : 'left-1'}`} />
                    </button>
                  </div>
                ))}

                {/* AI motivation */}
                <div className="pt-2 border-t border-white/8 space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-purple-400/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                      <Zap className="w-4 h-4 text-purple-400" />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-medium text-white">AI Motivation</p>
                      <p className="text-xs text-text-secondary mt-0.5">
                        GPT generates a personalised motivational message for each client. Requires OPENAI_API_KEY.
                      </p>
                    </div>
                    <button
                      onClick={() => setNotifConfig(c => ({ ...c, aiMotivationEnabled: !c.aiMotivationEnabled }))}
                      className={`w-11 h-6 rounded-full transition-colors relative flex-shrink-0 mt-1 ${notifConfig.aiMotivationEnabled ? 'bg-purple-500' : 'bg-surface-elevated'}`}
                    >
                      <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${notifConfig.aiMotivationEnabled ? 'left-6' : 'left-1'}`} />
                    </button>
                  </div>
                  {notifConfig.aiMotivationEnabled && (
                    <div>
                      <label className="text-xs text-text-secondary mb-1 block">Frequency</label>
                      <div className="flex gap-2">
                        {(['daily', 'weekly'] as const).map(s => (
                          <button
                            key={s}
                            onClick={() => setNotifConfig(c => ({ ...c, aiMotivationSchedule: s }))}
                            className={`px-4 py-2 rounded-xl text-xs font-medium transition-colors ${notifConfig.aiMotivationSchedule === s ? 'bg-accent text-black' : 'bg-surface-elevated text-text-secondary'}`}
                          >
                            {s === 'weekly' ? 'Weekly (Wednesdays)' : 'Daily'}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex gap-2">
                  <Button onClick={handleSaveNotifConfig} loading={savingNotifConfig} fullWidth>
                    Save Rules
                  </Button>
                  <Button variant="secondary" onClick={handleRunCronNow} loading={processingCron} title="Run all enabled auto-rules right now">
                    <RefreshCw className="w-4 h-4" /> Run Now
                  </Button>
                </div>
              </Card>

              {/* Milestone */}
              <Card className="p-4 border-accent/20 bg-accent/5">
                <div className="flex items-center gap-3">
                  <Trophy className="w-8 h-8 text-accent flex-shrink-0" />
                  <div>
                    <p className="text-sm font-bold text-white">Milestone notifications</p>
                    <p className="text-xs text-text-secondary mt-0.5">
                      These fire automatically when a user completes 10, 25, or 50 workouts — no configuration needed.
                    </p>
                  </div>
                </div>
              </Card>
            </>
          )}
        </div>
      )}

      {/* ── Membership ───────────────────────────────────────────────────────── */}
      {tab === 'membership' && (
        <div className="space-y-5">
          {membershipLoading ? (
            <div className="space-y-3">{[1,2,3].map(i => <Skeleton key={i} className="h-20 rounded-xl" />)}</div>
          ) : (
            <>
              {/* Stripe holds these, so the panel loads them itself rather
                  than joining the membership config load above. */}
              <PromoCodesPanel />

              {/* Enable / fee */}
              <Card className="p-4 lg:p-5 space-y-4">
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-accent" /> Membership Settings
                </h2>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-white">Enable Membership System</p>
                    <p className="text-xs text-text-secondary mt-0.5">Restrict features to paying members only</p>
                  </div>
                  <button
                    onClick={() => setMembership(m => ({ ...m, enabled: !m.enabled }))}
                    className={`w-11 h-6 rounded-full transition-colors relative ${membership.enabled ? 'bg-accent' : 'bg-surface-elevated'}`}
                  >
                    <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${membership.enabled ? 'left-6' : 'left-1'}`} />
                  </button>
                </div>
                <div>
                  <label className="text-xs text-text-secondary mb-2 block">Default theme</label>
                  <select
                    value={membership.defaultTheme ?? DEFAULT_THEME}
                    onChange={(e) => setMembership(m => ({ ...m, defaultTheme: e.target.value }))}
                    className="w-full rounded-xl bg-surface border border-white/10 px-3 py-2 text-sm text-white"
                  >
                    {THEMES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                  <p className="text-xs text-text-tertiary mt-1.5">What every member sees, on the website and in both apps, until they choose a theme of their own. The start page (/start) follows it too: a light theme here makes that page light, a dark one makes it dark. A member&apos;s own choice only ever applies to their account.</p>
                </div>
                {membership.enabled && (
                  <>
                    <p className="text-xs text-text-tertiary -mt-1">
                      Pricing, descriptions, and per-plan feature access now live in <span className="text-white font-medium">Membership Plans</span> below — create as many tiers as you want. These settings apply globally, across every plan.
                    </p>
                    <div>
                      <label className="text-xs text-text-secondary mb-2 block">Free Trial Period</label>
                      <div className="grid grid-cols-4 gap-2">
                        {([0, 7, 14, 30] as const).map((d) => (
                          <button
                            key={d}
                            onClick={() => setMembership(m => ({
                              ...m,
                              trialDays: d,
                              // Paid Trial's own toggle only renders inside
                              // the trialDays > 0 block below — setting Trial
                              // Days back to "None" without also clearing this
                              // hid the only control that could turn it off,
                              // while leaving Full Platform Lock's toggle
                              // permanently disabled (it's disabled whenever
                              // paidTrialEnabled is true), trapping the admin.
                              paidTrialEnabled: d === 0 ? false : m.paidTrialEnabled,
                            }))}
                            className={`py-2 rounded-xl text-xs font-bold transition-all border ${membership.trialDays === d ? 'bg-accent text-black border-accent' : 'border-white/10 text-text-secondary'}`}
                          >
                            {d === 0 ? 'None' : `${d}d`}
                          </button>
                        ))}
                      </div>
                      <p className="text-xs text-text-tertiary mt-1.5">
                        {membership.paidTrialEnabled
                          ? 'New members get this many days on the trial price below before being charged the plan\'s full price.'
                          : 'New members get this many days free before being charged.'}
                      </p>
                    </div>
                    {membership.trialDays > 0 && (
                      <div className="p-3 bg-surface-elevated rounded-xl space-y-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm font-medium text-white">Paid Trial</p>
                            <p className="text-xs text-text-secondary mt-0.5">Charge a small fee upfront instead of a free, no-card trial — filters out non-payers and gets you paid from day one.</p>
                          </div>
                          <button
                            onClick={() => setMembership(m => ({
                              ...m,
                              paidTrialEnabled: !m.paidTrialEnabled,
                              // A paid trial only ever gets enforced through
                              // the checkout paywall (LockedScreen) — without
                              // Full Platform Lock also on, nothing would
                              // ever prompt payment and the trial fee would
                              // never actually get charged to anyone.
                              fullLock: !m.paidTrialEnabled ? true : m.fullLock,
                            }))}
                            className={`w-11 h-6 rounded-full transition-colors relative flex-shrink-0 ${membership.paidTrialEnabled ? 'bg-accent' : 'bg-surface'}`}
                          >
                            <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${membership.paidTrialEnabled ? 'left-6' : 'left-1'}`} />
                          </button>
                        </div>
                        {membership.paidTrialEnabled && (
                          <div>
                            <label className="text-xs text-text-secondary mb-1 block">Trial Price (USD, charged immediately)</label>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={((membership.trialPriceCents ?? 100) / 100).toFixed(2)}
                              onChange={e => setMembership(m => ({ ...m, trialPriceCents: Math.round((parseFloat(e.target.value) || 0) * 100) }))}
                              className="w-full bg-surface border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-accent/50"
                            />
                            <p className="text-xs text-text-tertiary mt-1.5">
                              e.g. $1.00 for {membership.trialDays} days, then the member&apos;s chosen plan price applies automatically.
                            </p>
                          </div>
                        )}

                        {!membership.paidTrialEnabled && (
                          <div className="flex items-center justify-between pt-3 border-t border-white/8">
                            <div className="pr-3">
                              <p className="text-sm font-medium text-white">Card Up Front</p>
                              <p className="text-xs text-text-secondary mt-0.5">
                                Still {membership.trialDays} days free, but the member checks out and enters a card on day one —
                                then it bills automatically when the trial ends. Without this, they hit a paywall on day{' '}
                                {membership.trialDays + 1} and have to actively decide to subscribe.
                              </p>
                            </div>
                            <button
                              onClick={() => setMembership(m => ({
                                ...m,
                                cardUpFrontTrial: !m.cardUpFrontTrial,
                                // Same reasoning as Paid Trial: this is only
                                // ever enforced through the checkout paywall,
                                // so without Full Platform Lock nothing would
                                // send anyone to checkout and no card would
                                // ever be collected.
                                fullLock: !m.cardUpFrontTrial ? true : m.fullLock,
                              }))}
                              className={`w-11 h-6 rounded-full transition-colors relative flex-shrink-0 ${membership.cardUpFrontTrial ? 'bg-accent' : 'bg-surface'}`}
                            >
                              <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${membership.cardUpFrontTrial ? 'left-6' : 'left-1'}`} />
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-white">Full Platform Lock</p>
                        <p className="text-xs text-text-secondary mt-0.5">
                          {membership.paidTrialEnabled || membership.cardUpFrontTrial
                            ? `Required while ${membership.paidTrialEnabled ? 'Paid Trial' : 'Card Up Front'} is on — non-members must check out to get in.`
                            : 'Non-members can only see the dashboard'}
                        </p>
                      </div>
                      <button
                        onClick={() => !membership.paidTrialEnabled && !membership.cardUpFrontTrial && setMembership(m => ({ ...m, fullLock: !m.fullLock }))}
                        disabled={membership.paidTrialEnabled}
                        className={`w-11 h-6 rounded-full transition-colors relative flex-shrink-0 ${membership.fullLock ? 'bg-danger' : 'bg-surface-elevated'} ${membership.paidTrialEnabled ? 'opacity-50 cursor-not-allowed' : ''}`}
                      >
                        <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${membership.fullLock ? 'left-6' : 'left-1'}`} />
                      </button>
                    </div>
                  </>
                )}
              </Card>

              {/* Limited-time discount */}
              {membership.enabled && (
                <Card className="p-4 lg:p-5 space-y-4">
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <Zap className="w-4 h-4 text-accent" /> Limited-Time Discount
                  </h2>
                  <p className="text-xs text-text-secondary">
                    Applies to the first payment on new membership and coaching plan checkouts while active. Leave at 0% to disable.
                  </p>
                  {membership.paidTrialEnabled && (membership.discountPercent ?? 0) > 0 && (
                    <div className="p-2.5 bg-accent/10 border border-accent/20 rounded-xl text-xs text-accent">
                      Under Paid Trial, Stripe has no way to discount a later charge from a checkout-time coupon — so this discount is applied to the ${((membership.trialPriceCents ?? 100) / 100).toFixed(2)} trial fee itself instead, not the ongoing plan price, which stays full price after the trial.
                    </div>
                  )}
                  {/* min-w-0 on both cells: a datetime-local input has an
                      intrinsic width iOS Safari will not shrink below, and a
                      grid track's default min-width is auto — so the Expires
                      box grew past the card edge on a phone. */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="min-w-0">
                      <label className="text-xs text-text-secondary mb-1 block">Discount %</label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={membership.discountPercent ?? 0}
                        onChange={e => setMembership(m => ({ ...m, discountPercent: parseInt(e.target.value) || 0 }))}
                        className="w-full bg-surface border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-accent/50"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="text-xs text-text-secondary mb-1 block">Expires</label>
                      <input
                        type="datetime-local"
                        value={membership.discountExpiresAt ? membership.discountExpiresAt.slice(0, 16) : ''}
                        onChange={e => setMembership(m => ({ ...m, discountExpiresAt: e.target.value ? new Date(e.target.value).toISOString() : undefined }))}
                        className="w-full min-w-0 max-w-full appearance-none bg-surface border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-accent/50 [color-scheme:dark]"
                      />
                    </div>
                  </div>
                  {(membership.discountPercent ?? 0) > 0 && membership.discountExpiresAt && new Date(membership.discountExpiresAt).getTime() > Date.now() && (
                    <div className="p-2.5 bg-success/10 border border-success/20 rounded-xl text-xs text-success">
                      Active: {membership.discountPercent}% off until {new Date(membership.discountExpiresAt).toLocaleString()}
                    </div>
                  )}
                </Card>
              )}

              {/* Locked features */}
              {membership.enabled && !membership.fullLock && (
                <Card className="p-4 lg:p-5 space-y-3">
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <Shield className="w-4 h-4 text-accent" /> Lockable Features
                  </h2>
                  <p className="text-xs text-text-secondary">Non-members see a paywall on these features.</p>
                  {LOCKABLE_FEATURE_OPTIONS.map(({ id, label, desc }) => (
                    <div key={id} className="flex items-center justify-between py-1">
                      <div>
                        <p className="text-sm font-medium text-white">{label}</p>
                        <p className="text-xs text-text-secondary">{desc}</p>
                      </div>
                      <button
                        onClick={() => toggleLockedFeature(id)}
                        className={`w-11 h-6 rounded-full transition-colors relative ${(membership.lockedFeatures ?? []).includes(id) ? 'bg-accent' : 'bg-surface-elevated'}`}
                      >
                        <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${(membership.lockedFeatures ?? []).includes(id) ? 'left-6' : 'left-1'}`} />
                      </button>
                    </div>
                  ))}
                </Card>
              )}

              <Button onClick={handleSaveMembership} loading={savingMembership} fullWidth>
                Save Membership Settings
              </Button>

              {/* ── Membership Plans (instant self-serve tiers) ── */}
              {membership.enabled && (
              <Card className="p-4 lg:p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-accent" /> Membership Plans
                  </h2>
                  <Button size="sm" onClick={() => {
                    setEditingMembershipPlan(null);
                    setMembershipPlanForm({ name: '', description: '', priceMonthly: '', price3mo: '', price6mo: '', price12mo: '', currency: 'USD', features: '', active: true, featureAccess: [] });
                    setShowMembershipPlanForm(true);
                  }}>
                    <Plus className="w-3.5 h-3.5" /> New Plan
                  </Button>
                </div>
                <p className="text-xs text-text-secondary">
                  Create as many pricing tiers as you want — users pick one and pay instantly. Each plan controls its own price and which tools it unlocks (Tool Access below). Leave Tool Access unchecked to grant every feature.
                </p>

                {showMembershipPlanForm && !editingMembershipPlan && (
                  <div className="bg-surface-elevated rounded-2xl p-4 space-y-3 border border-accent/30">
                    {renderMembershipPlanForm()}
                  </div>
                )}

                {membershipPlans.length === 0 && !showMembershipPlanForm ? (
                  <p className="text-text-tertiary text-sm text-center py-3">No membership plans yet. Create one above.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 lg:gap-4 items-stretch">
                    {membershipPlans.map((plan) => (
                      editingMembershipPlan?.id === plan.id && showMembershipPlanForm ? (
                        <div key={plan.id} className="md:col-span-2 xl:col-span-3 bg-surface-elevated rounded-2xl p-4 space-y-3 border border-accent/30">
                          {renderMembershipPlanForm()}
                        </div>
                      ) : (
                      <div key={plan.id} className={`p-4 lg:p-5 rounded-2xl border flex flex-col gap-3 min-w-0 ${plan.mostPopular ? 'border-accent/40 shadow-glow-sm bg-surface' : 'border-white/8 bg-surface'} ${plan.active ? '' : 'opacity-60'}`}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-base font-bold text-white">{plan.name}</p>
                              {plan.active ? <Pill tone="ok">Active</Pill> : <Pill tone="muted">Inactive</Pill>}
                              {plan.mostPopular && <Pill tone="accent">★ Most popular</Pill>}
                            </div>
                            {/* The shortest term the plan actually sells is
                                the headline; any longer terms sit underneath.
                                Built from getPlanBillingPeriods, the same
                                helper the landing page and the paywall use,
                                for two reasons the old version got wrong:
                                it read priceMonthly alone, so an annual-only
                                plan showed "No price" while the landing
                                correctly showed 12 months; and it printed
                                every figure with toFixed(0), which turned
                                29.99 into 30. The admin card is where you
                                check a price is right — it cannot be the one
                                place that rounds it. */}
                            {(() => {
                              const periods = getPlanBillingPeriods(plan);
                              const [head, ...rest] = periods;
                              return (
                                <>
                                  <p className="mt-2 leading-none">
                                    <span className="text-[28px] font-extrabold tracking-tight text-white tabular-nums">
                                      {head ? `${plan.currency} ${formatMoney(head.price)}` : 'No price'}
                                    </span>
                                    {head && (
                                      <span className="text-sm text-text-secondary">
                                        {' '}/ {head.months === 1 ? 'month' : `${head.months} months`}
                                      </span>
                                    )}
                                  </p>
                                  {rest.length > 0 && (
                                    <p className="text-xs text-text-tertiary mt-1.5 tabular-nums">
                                      {rest.map((t) => `${t.months} mo ${plan.currency} ${formatMoney(t.price)}`).join(' · ')}
                                    </p>
                                  )}
                                </>
                              );
                            })()}
                            {plan.description && <p className="text-xs text-text-secondary mt-1">{plan.description}</p>}
                            {plan.features.length > 0 && (
                              <ul className="mt-2 space-y-0.5">
                                {plan.features.map((f, i) => (
                                  <li key={i} className="text-xs text-text-secondary flex items-center gap-1.5">
                                    <CheckCircle className="w-3 h-3 text-accent flex-shrink-0" />{f}
                                  </li>
                                ))}
                              </ul>
                            )}
                            {/* Reads the pruned list: a plan holding only
                                retired ids ('leaderboard', 'ai-chat') is not
                                restricted to anything real, and saying it is
                                sent admins hunting for checkboxes that no
                                longer exist. Saving the plan drops them. */}
                            <div className="mt-3">
                              <KV
                                k="Tool access"
                                v={pruneFeatureAccess(plan.featureAccess).length > 0
                                  ? <span className="text-accent">{pruneFeatureAccess(plan.featureAccess).length} of {GATED_FEATURES.length} features · {pruneFeatureAccess(plan.featureAccess).map((id) => GATED_FEATURES.find((f) => f.id === id)?.label ?? id).join(', ')}</span>
                                  : <span className="text-success">Everything</span>}
                              />
                            </div>
                          </div>
                          <div className="flex gap-1 flex-shrink-0">
                            <button
                              onClick={() => handleSetMostPopular(plan.id)}
                              disabled={plan.mostPopular}
                              title={plan.mostPopular ? 'This is the Most Popular plan' : 'Mark as Most Popular'}
                              className={`p-2.5 rounded-lg transition-colors ${plan.mostPopular ? 'text-accent cursor-default' : 'text-text-secondary hover:text-accent hover:bg-accent/10'}`}
                            >
                              <Star className="w-3.5 h-3.5" fill={plan.mostPopular ? 'currentColor' : 'none'} />
                            </button>
                            <button onClick={() => startEditMembershipPlan(plan)} className="p-2.5 rounded-lg hover:bg-white/5 text-text-secondary hover:text-white transition-colors">
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => handleDeleteMembershipPlan(plan)} className="p-2.5 rounded-lg hover:bg-danger/10 text-text-secondary hover:text-danger transition-colors">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                      )
                    ))}
                  </div>
                )}
              </Card>
              )}

              {/* ── Coaching Plans ── */}
              <Card className="p-4 lg:p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-accent" /> Coaching Plans <span className="text-xs font-normal text-text-tertiary">(1:1 application)</span>
                  </h2>
                  <Button size="sm" onClick={() => {
                    setEditingPlan(null);
                    setPlanForm({ name: '', description: '', priceMonthly: '', currency: 'USD', features: '', active: true, featureAccess: [] });
                    setShowPlanForm(true);
                  }}>
                    <Plus className="w-3.5 h-3.5" /> New Plan
                  </Button>
                </div>
                <p className="text-xs text-text-secondary">Separate from Membership Plans above — these are reviewed manually via a coaching application, not purchased instantly. Coaching programs (marked 1:1) are unlocked by any active plan.</p>

                {showPlanForm && !editingPlan && (
                  <div className="bg-surface-elevated rounded-2xl p-4 space-y-3 border border-accent/30">
                    {renderCoachingPlanForm()}
                  </div>
                )}

                {coachingPlans.length === 0 && !showPlanForm ? (
                  <p className="text-text-tertiary text-sm text-center py-3">No coaching plans yet. Create one above.</p>
                ) : (
                  <div className="space-y-3">
                    {coachingPlans.map((plan) => (
                      editingPlan?.id === plan.id && showPlanForm ? (
                        <div key={plan.id} className="bg-surface-elevated rounded-2xl p-4 space-y-3 border border-accent/30">
                          {renderCoachingPlanForm()}
                        </div>
                      ) : (
                      <div key={plan.id} className={`p-4 rounded-2xl border ${plan.active ? 'border-accent/20 bg-accent/5' : 'border-white/8 opacity-60'}`}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-sm font-bold text-white">{plan.name}</p>
                              {plan.active ? <Badge variant="success">Active</Badge> : <Badge variant="muted">Inactive</Badge>}
                            </div>
                            <p className="text-sm font-black text-accent mt-0.5">{plan.currency} {plan.priceMonthly.toFixed(2)}/mo</p>
                            {plan.description && <p className="text-xs text-text-secondary mt-1">{plan.description}</p>}
                            {plan.features.length > 0 && (
                              <ul className="mt-2 space-y-0.5">
                                {plan.features.map((f, i) => (
                                  <li key={i} className="text-xs text-text-secondary flex items-center gap-1.5">
                                    <CheckCircle className="w-3 h-3 text-accent flex-shrink-0" />{f}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                          <div className="flex gap-1 flex-shrink-0">
                            <button onClick={() => startEditPlan(plan)} className="p-2.5 rounded-lg hover:bg-white/5 text-text-secondary hover:text-white transition-colors">
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => handleDeletePlan(plan)} className="p-2.5 rounded-lg hover:bg-danger/10 text-text-secondary hover:text-danger transition-colors">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                      )
                    ))}
                  </div>
                )}
              </Card>

              {/* Client membership management */}
              <Card className="p-4 lg:p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-white flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-gradient-accent text-black flex items-center justify-center flex-shrink-0">
                        <Users className="w-3.5 h-3.5" />
                      </span>
                      Client Access
                    </h2>
                    <p className="text-xs text-text-secondary mt-1">Manually grant membership and assign coaching plans to each client.</p>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="wf-readout text-[10px] font-bold text-text-tertiary hidden sm:inline">
                      {clients.length}{totalUsers !== null && users.length < totalUsers ? ` of ${totalUsers}` : ''}
                    </span>
                    <select
                      aria-label="Clients per page"
                      value={accessPerPage}
                      onChange={(e) => { setAccessPerPage(Number(e.target.value)); setAccessPage(1); }}
                      className="bg-surface border border-white/10 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-white focus:outline-none focus:border-accent/50"
                    >
                      {[20, 40, 60, 100].map((n) => <option key={n} value={n}>{n} / page</option>)}
                    </select>
                  </div>
                </div>
                {clients.length === 0 ? (
                  <p className="text-text-tertiary text-sm text-center py-4">No clients yet.</p>
                ) : pagedAccess.map((u) => {
                  const mem = (u as UserData & { membership?: { status?: string; planId?: string; planName?: string } }).membership;
                  const isMember = mem?.status === 'active';
                  const currentPlanId = mem?.planId;
                  const currentPlanName = mem?.planName;
                  return (
                    <div key={u.id} className="relative overflow-hidden rounded-2xl border border-white/10 bg-black/20 p-3 space-y-2">
                      {/* The same surface as the home workout card and the
                          program screen, so the admin's list belongs to the
                          app it manages. Members get the lit corner; free
                          accounts stay flat, so status reads at a glance. */}
                      {isMember && <div aria-hidden className="wf-ember pointer-events-none absolute inset-0" />}
                      <div aria-hidden className="wf-dots pointer-events-none absolute inset-0 opacity-60" />
                      <div className="relative flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-black flex-shrink-0 ${isMember ? 'bg-gradient-accent text-black shadow-glow-sm' : 'border border-white/10 bg-surface text-text-secondary'}`}>
                          {u.displayName?.[0]?.toUpperCase() || '?'}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-white truncate">{u.displayName || 'Unknown'}</p>
                          <p className="text-xs text-text-secondary truncate">{u.email}</p>
                          {currentPlanName && <p className="text-xs text-accent mt-0.5">📋 {currentPlanName}</p>}
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          {u.email && (
                            <button
                              onClick={() => { setEmailingMember(u); setEmailDraft({ subject: '', body: '' }); }}
                              title="Email this member"
                              aria-label="Email this member"
                              className="p-2 rounded-lg hover:bg-white/5 text-text-secondary hover:text-accent transition-colors"
                            >
                              <MailIcon className="w-4 h-4" />
                            </button>
                          )}
                          {(() => {
                            const ending = isMember && (u as UserData & { membership?: { cancelAtPeriodEnd?: boolean } }).membership?.cancelAtPeriodEnd === true;
                            const busy = togglingMember === u.id;
                            return (
                              <>
                                {isMember
                                  ? <Badge variant={ending ? 'info' : 'success'}>{ending ? 'Ending' : 'Member'}</Badge>
                                  : <Badge variant="muted">Free</Badge>}
                                {membership.enabled && (
                                  isMember ? (
                                    ending ? (
                                      // A pending cancellation: the one useful action is to undo it.
                                      <button
                                        onClick={() => handleMembershipAction(u, 'active')}
                                        disabled={busy}
                                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-accent-muted text-accent hover:bg-accent/20 transition-colors"
                                      >
                                        {busy ? '…' : 'Keep'}
                                      </button>
                                    ) : (
                                      <button
                                        onClick={() => setCancellingMember(u)}
                                        disabled={busy}
                                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-danger/10 text-danger hover:bg-danger/20 transition-colors"
                                      >
                                        {busy ? '…' : 'Cancel…'}
                                      </button>
                                    )
                                  ) : (
                                    <button
                                      onClick={() => handleMembershipAction(u, 'active')}
                                      disabled={busy}
                                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-accent-muted text-accent hover:bg-accent/20 transition-colors"
                                    >
                                      {busy ? '…' : 'Grant'}
                                    </button>
                                  )
                                )}
                              </>
                            );
                          })()}
                        </div>
                      </div>
                      {(membershipPlans.filter(p => p.active).length > 0 || coachingPlans.filter(p => p.active).length > 0) && (
                        <div className="flex items-center gap-2 pl-11">
                          <select
                            // min-w-0 is load-bearing: a flex item's default
                            // min-width:auto means this select refuses to
                            // shrink below its widest OPTION's text ("1:1
                            // Personal Coaching — USD 299.00/mo"), which
                            // pushed the "Remove plan" button clean off the
                            // right edge of the screen on mobile.
                            className="flex-1 min-w-0 bg-surface border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-accent/50"
                            defaultValue=""
                            onChange={async (e) => {
                              const pid = e.target.value;
                              if (!pid) return;
                              const plan = membershipPlans.find(p => p.id === pid) ?? coachingPlans.find(p => p.id === pid);
                              if (plan) await handleAssignPlan(u, plan.id, plan.name);
                              e.target.value = '';
                            }}
                          >
                            <option value="">Assign plan…</option>
                            {membershipPlans.filter(p => p.active).length > 0 && (
                              <optgroup label="Membership Plans">
                                {membershipPlans.filter(p => p.active).map(p => {
                                  const period = getPlanBillingPeriods(p)[0];
                                  return (
                                    <option key={p.id} value={p.id}>
                                      {p.name}{period ? ` — ${p.currency} ${period.price}${period.months === 1 ? '/mo' : ` / ${period.months}mo`}` : ''}
                                    </option>
                                  );
                                })}
                              </optgroup>
                            )}
                            {coachingPlans.filter(p => p.active).length > 0 && (
                              <optgroup label="Coaching Plans">
                                {coachingPlans.filter(p => p.active).map(p => (
                                  <option key={p.id} value={p.id}>{p.name} — {p.currency} {p.priceMonthly}/mo</option>
                                ))}
                              </optgroup>
                            )}
                          </select>
                          {currentPlanId && (
                            <button
                              onClick={() => handleRevokePlan(u)}
                              disabled={assigningPlan === u.id}
                              className="px-2 py-1.5 rounded-lg text-xs text-danger hover:bg-danger/10 transition-colors whitespace-nowrap"
                            >
                              {assigningPlan === u.id ? '…' : 'Remove plan'}
                            </button>
                          )}
                        </div>
                      )}
                      <div className="flex items-center gap-2 pl-11">
                        <Badge variant={u.role === 'trainer' ? 'accent' : 'muted'}>{u.role === 'trainer' ? 'Trainer' : 'User'}</Badge>
                        {u.id !== user?.uid && (
                          <button
                            onClick={() => handleSetRole(u, u.role === 'trainer' ? 'user' : 'trainer')}
                            disabled={changingRole === u.id}
                            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-surface border border-white/10 text-text-secondary hover:text-white hover:border-white/20 transition-colors whitespace-nowrap"
                          >
                            {changingRole === u.id ? '…' : u.role === 'trainer' ? 'Demote to User' : 'Make Trainer'}
                          </button>
                        )}
                        {u.role !== 'trainer' && trainers.length > 0 && (
                          <select
                            className="flex-1 bg-surface border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-accent/50"
                            value={u.trainerId || ''}
                            disabled={assigningTrainer === u.id}
                            onChange={(e) => handleAssignTrainer(u, e.target.value)}
                          >
                            <option value="">No trainer assigned</option>
                            {trainers.map((t) => (
                              <option key={t.id} value={t.id}>{t.displayName || t.email}</option>
                            ))}
                          </select>
                        )}
                      </div>
                      {/* trialUsedAt is one-way by design (it's what stops
                          cancel-and-resubscribe farming a fresh trial every
                          cycle) but had no reset at all — so a signup that
                          broke halfway, or a refunded charge, left someone
                          permanently billed in full on their next checkout
                          with no way to put it right short of editing
                          Firestore by hand. */}
                      {(u as UserData & { trialUsedAt?: unknown }).trialUsedAt != null && (
                        <div className="flex items-center gap-2 pl-11">
                          <span className="text-xs text-text-tertiary">Trial already used</span>
                          <button
                            onClick={() => handleResetTrial(u)}
                            disabled={resettingTrial === u.id}
                            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-surface border border-white/10 text-text-secondary hover:text-white hover:border-white/20 transition-colors whitespace-nowrap disabled:opacity-50"
                          >
                            {resettingTrial === u.id ? '…' : 'Reset trial'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
                {accessTotalPages > 1 && (
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <Button size="sm" variant="ghost" disabled={accessPageSafe <= 1} onClick={() => setAccessPage((p) => Math.max(1, p - 1))}>
                      Previous
                    </Button>
                    <p className="text-xs text-text-secondary tabular-nums">
                      Page {accessPageSafe} of {accessTotalPages}
                      <span className="text-text-tertiary">
                        {' '}· {(accessPageSafe - 1) * accessPerPage + 1}–{Math.min(accessPageSafe * accessPerPage, clients.length)}
                      </span>
                    </p>
                    <Button size="sm" variant="ghost" disabled={accessPageSafe >= accessTotalPages} onClick={() => setAccessPage((p) => Math.min(accessTotalPages, p + 1))}>
                      Next
                    </Button>
                  </div>
                )}
                {/* The list is loaded in blocks of USERS_PAGE. Say so, rather
                    than let a page count that stops at 500 look like the
                    whole membership. */}
                {totalUsers !== null && users.length < totalUsers && (
                  <Button fullWidth variant="secondary" onClick={loadMoreUsers} loading={loadingMoreUsers}>
                    Load {Math.min(USERS_PAGE, totalUsers - users.length)} more ({users.length} of {totalUsers} loaded)
                  </Button>
                )}
              </Card>
            </>
          )}
        </div>
      )}

      {/* ── Coaching Applications ─────────────────────────────────────────────── */}
      {/* ── Support ──────────────────────────────────────────────────────────── */}
      {tab === 'support' && (
        activeTicket ? (
          <Card className="p-4 lg:p-5 flex flex-col h-[70vh]">
            <div className="flex items-center gap-3 pb-3 border-b border-white/8 mb-3">
              <button
                onClick={() => setActiveTicketId(null)}
                aria-label="Back to all support requests"
                className="p-1.5 rounded-lg hover:bg-white/5 text-text-secondary hover:text-white"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-white truncate">{activeTicket.subject}</p>
                <p className="text-xs text-text-secondary truncate">
                  {activeTicket.userDisplayName} · {activeTicket.userEmail}
                </p>
              </div>
              <SupportStatusPill status={activeTicket.status} />
            </div>

            <div className="flex flex-wrap gap-2 pb-3 border-b border-white/8 mb-3">
              {(['pending', 'ongoing', 'resolved'] as SupportTicketStatus[]).map((s) => (
                <Button
                  key={s}
                  size="sm"
                  variant={activeTicket.status === s ? 'primary' : 'secondary'}
                  disabled={updatingTicket === activeTicket.id || activeTicket.status === s}
                  onClick={() => handleTicketStatus(activeTicket, s)}
                >
                  {s === 'resolved' ? 'Mark Resolved' : `Mark ${s.charAt(0).toUpperCase() + s.slice(1)}`}
                </Button>
              ))}
              <Button size="sm" variant="danger" disabled={updatingTicket === activeTicket.id} onClick={() => handleDeleteTicket(activeTicket)}>
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </Button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {supportMsgLoading ? (
                <div className="space-y-2">{[1, 2, 3].map(i => <Skeleton key={i} className="h-10 rounded-xl" />)}</div>
              ) : (
                supportMessages.map((m) => (
                  <div key={m.id} className={`flex ${m.isFromAdmin ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[75%] rounded-2xl px-4 py-2.5 ${m.isFromAdmin ? 'bg-accent text-black' : 'bg-surface-elevated text-white'}`}>
                      {m.content && <p className="text-sm whitespace-pre-wrap break-words">{m.content}</p>}
                      <MessageAttachment message={m} />
                    </div>
                  </div>
                ))
              )}
              <div ref={supportEndRef} />
            </div>

            {activeTicket.status === 'resolved' ? (
              <div className="mt-3 pt-3 border-t border-white/8">
                <p className="text-xs text-text-secondary text-center">
                  This request is resolved — neither side can post to it. Mark it pending or ongoing to reopen the thread.
                </p>
              </div>
            ) : (
              <div className="pt-3 border-t border-white/8 mt-3 space-y-2">
                {supportFile && (
                  <PendingAttachment
                    file={supportFile}
                    uploading={supportUploading}
                    progress={supportProgress}
                    onClear={() => setSupportFile(null)}
                  />
                )}
                <div className="flex gap-2">
                  <AttachButton onPick={setSupportFile} disabled={sendingSupport || supportUploading} />
                  <input
                    value={supportMsgText}
                    onChange={e => setSupportMsgText(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendSupport(); } }}
                    placeholder="Reply to this request…"
                    aria-label="Reply"
                    className="flex-1 min-w-0 bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50"
                  />
                  <Button onClick={handleSendSupport} loading={sendingSupport || supportUploading} disabled={!supportMsgText.trim() && !supportFile}>
                    <Send className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            )}
          </Card>
        ) : (
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-bold text-white">Support Requests</h2>
              <p className="text-xs text-text-secondary mt-0.5">
                Opened by members from their profile. Marking one resolved closes the thread for both sides.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {(['all', 'pending', 'ongoing', 'resolved'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setSupportFilter(f)}
                  aria-pressed={supportFilter === f}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                    supportFilter === f ? 'bg-accent text-black' : 'text-text-secondary hover:text-white hover:bg-white/5'
                  }`}
                >
                  {f} ({f === 'all' ? supportTickets.length : supportTickets.filter(t => t.status === f).length})
                </button>
              ))}
            </div>

            {supportLoading ? (
              <div className="space-y-3">{[1, 2, 3].map(i => <Skeleton key={i} className="h-20 rounded-xl" />)}</div>
            ) : filteredTickets.length === 0 ? (
              <Card className="p-6 text-center">
                <p className="text-sm text-text-secondary">
                  {supportFilter === 'all' ? 'No support requests yet.' : `No ${supportFilter} requests.`}
                </p>
              </Card>
            ) : (
              <div className="space-y-2">
                {filteredTickets.map((t) => (
                  <Card key={t.id} className={`p-4 ${t.unreadByAdmin && t.status !== 'resolved' ? 'border-accent/40' : ''}`}>
                    <div className="flex items-start gap-3">
                      <div className="flex-1 min-w-0 cursor-pointer" onClick={() => openTicket(t)}>
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-bold text-white truncate">{t.subject}</p>
                          {t.unreadByAdmin && t.status !== 'resolved' && <span className="w-2 h-2 rounded-full bg-accent flex-shrink-0" />}
                        </div>
                        <p className="text-xs text-text-secondary truncate">{t.userDisplayName} · {t.userEmail}</p>
                        <p className="text-xs text-text-tertiary truncate mt-0.5">{t.lastMessage}</p>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <SupportStatusPill status={t.status} />
                        <button
                          onClick={() => handleDeleteTicket(t)}
                          disabled={updatingTicket === t.id}
                          title="Delete request"
                          aria-label={`Delete support request: ${t.subject}`}
                          className="p-2 rounded-lg text-text-tertiary hover:text-danger hover:bg-danger/10 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )
      )}

      {tab === 'coaching' && (
        <div className="space-y-4">
          <TrainerApplicationsPanel />
          <div className="grid grid-cols-3 gap-3 lg:gap-4">
            <StatTile label="Pending" value={coachingApplications.filter((a) => a.status === 'pending').length} caption="waiting on you" />
            <StatTile label="Approved" value={coachingApplications.filter((a) => a.status === 'approved').length} caption="sent a pay link" />
            <StatTile label="Rejected" value={coachingApplications.filter((a) => a.status === 'rejected').length} caption="notified" />
          </div>
          <p className="text-xs text-text-secondary">
            Review intake forms, then approve or reject. Approved clients get a notification with a pay button; rejected clients are notified too.
          </p>

          {loadingApplications ? (
            <div className="space-y-3">{[1, 2, 3].map(i => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
          ) : coachingApplications.length === 0 ? (
            <Card className="p-6 text-center">
              <p className="text-sm text-text-secondary">No applications yet.</p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 lg:gap-4 items-start">
              {coachingApplications.map((app) => (
                <Card key={app.id} className="p-4 lg:p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-white">{app.userName}</p>
                      <p className="text-xs text-text-secondary">{app.userEmail}</p>
                      <p className="text-xs text-accent mt-0.5">{app.planName}</p>
                    </div>
                    <Pill tone={app.status === 'pending' ? 'accent' : app.status === 'approved' ? 'ok' : 'danger'}>
                      {app.status.charAt(0).toUpperCase() + app.status.slice(1)}
                    </Pill>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div><span className="text-text-tertiary">Weight:</span> <span className="text-white">{app.currentWeight || '—'}</span></div>
                    <div><span className="text-text-tertiary">Availability:</span> <span className="text-white">{app.availability || '—'}</span></div>
                    <div className="col-span-2"><span className="text-text-tertiary">Goals:</span> <span className="text-white">{app.goals || '—'}</span></div>
                    <div className="col-span-2"><span className="text-text-tertiary">Experience:</span> <span className="text-white">{app.experience || '—'}</span></div>
                    {app.injuries && (
                      <div className="col-span-2"><span className="text-text-tertiary">Injuries:</span> <span className="text-white">{app.injuries}</span></div>
                    )}
                    {/* Health screening / lifestyle answers from the
                        application form. Rendered generically so any
                        question added to HealthScreening.tsx shows up here
                        without needing a matching change in this file —
                        collecting answers a trainer can't read would be
                        pointless. Booleans render as Yes/No; the free-text
                        detail fields render as-is. */}
                    {app.medicalHistory && Object.keys(app.medicalHistory).length > 0 && (
                      <div className="col-span-2 mt-1 pt-2 border-t border-white/8">
                        <p className="text-text-tertiary mb-1.5">Health screening &amp; lifestyle</p>
                        <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                          {Object.entries(app.medicalHistory).map(([key, value]) => (
                            <div key={key}>
                              <span className="text-text-tertiary">
                                {key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())}:
                              </span>{' '}
                              <span className="text-white">
                                {typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {app.status === 'rejected' && app.rejectionReason && (
                      <div className="col-span-2"><span className="text-text-tertiary">Rejection reason:</span> <span className="text-danger">{app.rejectionReason}</span></div>
                    )}
                  </div>

                  {app.status === 'pending' && coaches.length > 0 && (
                    <label className="block text-xs text-text-secondary pt-1">
                      Coach for this member
                      <select
                        className="mt-1 w-full bg-surface border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50"
                        value={appCoach[app.id] ?? ''}
                        onChange={(e) => setAppCoach(prev => ({ ...prev, [app.id]: e.target.value }))}
                      >
                        <option value="">Choose a coach…</option>
                        {coaches.map((t) => (
                          <option key={t.id} value={t.id}>{t.displayName || t.email}{t.role === 'admin' ? ' (admin)' : ''}</option>
                        ))}
                        <option value="none">Decide later</option>
                      </select>
                    </label>
                  )}
                  {app.status === 'pending' && (
                    <div className="flex gap-2 pt-1">
                      <Button
                        size="sm"
                        fullWidth
                        onClick={() => handleApproveApplication(app)}
                        loading={reviewingApp === app.id}
                        disabled={coaches.length > 0 && !appCoach[app.id]}
                      >
                        <CheckCircle className="w-3.5 h-3.5" /> Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        fullWidth
                        onClick={() => { setRejectingApp(app); setRejectReason(''); }}
                        disabled={reviewingApp === app.id}
                      >
                        Reject
                      </Button>
                    </div>
                  )}

                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      fullWidth
                      onClick={() => startConversation({ id: app.userId, displayName: app.userName, email: app.userEmail })}
                    >
                      <MessageSquare className="w-3.5 h-3.5" /> Message {app.userName}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={deletingApp === app.id}
                      onClick={() => handleDeleteApplication(app)}
                      aria-label={`Delete ${app.userName}'s application`}
                      className="!text-text-tertiary hover:!text-danger"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Reject application modal */}
      {/* Cancelling a membership is a billing action, so it is never one
          tap. The two options say exactly what happens to the member and
          to their money; the graceful one comes first and is recommended. */}
      <Modal open={!!emailingMember} onClose={() => setEmailingMember(null)} title={`Email ${emailingMember?.displayName || emailingMember?.email || 'member'}`}>
        <div className="space-y-3">
          <p className="text-xs text-text-secondary">A direct message from you, in the app&apos;s email template. Not marketing: no unsubscribe line, and it is logged.</p>
          <input
            type="text" value={emailDraft.subject} onChange={(e) => setEmailDraft((d) => ({ ...d, subject: e.target.value }))} placeholder="Subject"
            className="w-full bg-surface border border-white/10 rounded-lg px-3 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50"
          />
          <textarea
            rows={6} value={emailDraft.body} onChange={(e) => setEmailDraft((d) => ({ ...d, body: e.target.value }))} placeholder="Write it like a message, not a newsletter."
            className="w-full bg-surface border border-white/10 rounded-lg px-3 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50"
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => setEmailingMember(null)}>Cancel</Button>
            <Button size="sm" onClick={handleEmailUser} loading={sendingEmail} disabled={!emailDraft.subject.trim() || !emailDraft.body.trim()}>Send</Button>
          </div>
        </div>
      </Modal>
      <Modal open={!!cancellingMember} onClose={() => setCancellingMember(null)} title={`Cancel ${cancellingMember?.displayName || 'this member'}'s membership`}>
        {cancellingMember && (() => {
          const hasStripe = !!(cancellingMember as UserData & { membership?: { stripeSubscriptionId?: string } }).membership?.stripeSubscriptionId;
          const busy = togglingMember === cancellingMember.id;
          return (
            <div className="space-y-3">
              {hasStripe ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleMembershipAction(cancellingMember, 'cancel_at_period_end')}
                  className="w-full text-left rounded-xl border border-accent/40 bg-accent/10 p-4 hover:bg-accent/15 transition-colors disabled:opacity-50"
                >
                  <p className="text-sm font-bold text-white">At the end of their billing period <span className="text-accent">· recommended</span></p>
                  <p className="text-xs text-text-secondary mt-1 leading-relaxed">
                    Stripe stops renewing. They keep access until the period they have already paid for runs out, then it ends on its own. Nothing to refund.
                  </p>
                </button>
              ) : (
                <p className="text-xs text-text-tertiary leading-relaxed">
                  This membership was granted by an admin — there is no billing period, so it can only be cancelled now.
                </p>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => handleMembershipAction(cancellingMember, 'none')}
                className="w-full text-left rounded-xl border border-danger/40 bg-danger/10 p-4 hover:bg-danger/15 transition-colors disabled:opacity-50"
              >
                <p className="text-sm font-bold text-white">Now</p>
                <p className="text-xs text-text-secondary mt-1 leading-relaxed">
                  {hasStripe
                    ? 'The Stripe subscription is cancelled immediately and access ends today. Any unused days are not refunded automatically — do that in Stripe if you owe them one.'
                    : 'Access ends today.'}
                </p>
              </button>
              <button type="button" onClick={() => setCancellingMember(null)} className="w-full text-center text-xs text-text-tertiary hover:text-white py-2">
                Never mind
              </button>
            </div>
          );
        })()}
      </Modal>
      <Modal open={!!rejectingApp} onClose={() => setRejectingApp(null)} title={`Reject ${rejectingApp?.userName ?? ''}'s Application`}>
        <div className="space-y-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-text-secondary">Reason (optional, shown to the user)</label>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Currently at full 1:1 capacity, please re-apply next month"
              rows={3}
              style={{ backgroundColor: 'var(--surface-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--foreground)' }}
              className="w-full border rounded-xl px-4 py-3 text-sm placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-accent/40 focus:border-accent/40 transition-all resize-none"
            />
          </div>
          <div className="flex gap-3">
            <Button variant="ghost" fullWidth onClick={() => setRejectingApp(null)}>Cancel</Button>
            <Button fullWidth loading={reviewingApp === rejectingApp?.id} onClick={handleRejectApplication}>Confirm Reject</Button>
          </div>
        </div>
      </Modal>

      {/* ── Exercise Library ──────────────────────────────────────────────────── */}
      {tab === 'library' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
            <StatTile label="Old clips" value={exerciseLibrary.length} caption="uploaded videos" />
            <StatTile label="Categories" value={muscleCategories.length} caption="muscle groups" />
            <StatTile label="Uncategorised" value={uncategorizedCount} caption={uncategorizedCount > 0 ? 'need a muscle group' : 'all sorted'} />
            <StatTile label="On Firebase" value={firebaseHostedCount} caption={firebaseHostedCount > 0 ? 're-upload to R2' : 'everything on R2'} />
          </div>
          <Demo3DLibrary clips={exerciseLibrary} />
          <p className="text-xs text-text-secondary">
            Bulk-upload by category. Names are read from the filenames. A clip plays only for an exercise with no 3D version.
          </p>
          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-surface border border-white/10 text-xs font-bold text-white cursor-pointer hover:border-accent/40 transition-colors">
            <input type="file" accept="application/json,.json" className="hidden" onChange={handleCleanupFile} disabled={cleaningLibrary} />
            <Upload className="w-4 h-4" /> {cleaningLibrary ? 'Cleaning library…' : 'Apply cleanup file (.json)'}
          </label>

          {/* ── Bulk Upload Panel ─────────────────────────────────────────────── */}
          <Card className="p-4 lg:p-5 space-y-4 border-accent/40 shadow-glow-sm">
            <div className="flex items-center gap-2">
              <Upload className="w-4 h-4 text-accent" />
              <h3 className="text-sm font-bold text-white">Bulk upload</h3>
            </div>

            {/* Category + Equipment selectors */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-text-secondary mb-1.5 block">Muscle Group / Category</label>
                <select
                  value={bulkCategory}
                  onChange={e => setBulkCategory(e.target.value)}
                  className="w-full bg-surface-elevated border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50"
                >
                  {muscleCategories.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-text-secondary mb-1.5 block">Equipment</label>
                <select
                  value={bulkEquipment}
                  onChange={e => setBulkEquipment(e.target.value)}
                  className="w-full bg-surface-elevated border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50"
                >
                  {equipmentOptions.map(e => <option key={e} value={e}>{e}</option>)}
                </select>
              </div>
            </div>

            {/* Drop zone */}
            <div
              ref={bulkDropRef}
              onDragOver={e => { e.preventDefault(); bulkDropRef.current?.classList.add('border-accent'); }}
              onDragLeave={() => bulkDropRef.current?.classList.remove('border-accent')}
              onDrop={e => {
                e.preventDefault();
                bulkDropRef.current?.classList.remove('border-accent');
                handleBulkFilePick(e.dataTransfer.files);
              }}
              className="border-2 border-dashed border-white/15 rounded-xl p-6 text-center cursor-pointer hover:border-accent/40 transition-colors"
              onClick={() => { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'video/*'; inp.multiple = true; inp.onchange = (e) => handleBulkFilePick((e.target as HTMLInputElement).files); inp.click(); }}
            >
              <Upload className="w-6 h-6 text-text-tertiary mx-auto mb-2" />
              <p className="text-sm text-text-secondary">Drop video files here or <span className="text-accent">browse</span></p>
              <p className="text-xs text-text-tertiary mt-1">MP4 · MOV · WebM — select multiple at once</p>
              <p className="text-xs text-text-tertiary">Names are auto-parsed from filenames</p>
            </div>

            {/* Staging list */}
            {bulkFiles.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-text-secondary font-medium">{bulkFiles.length} file{bulkFiles.length !== 1 ? 's' : ''} staged</p>
                  <button onClick={() => setBulkFiles([])} className="text-xs text-red-400 hover:underline" disabled={bulkUploading}>Clear all</button>
                </div>
                {bulkFiles.map(item => (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-3 space-y-2 ${
                      item.status === 'done' ? 'border-success/30 bg-success/5' :
                      item.status === 'error' ? 'border-red-500/30 bg-red-500/5' :
                      item.status === 'uploading' ? 'border-accent/30 bg-accent/5' :
                      'border-white/8 bg-surface-elevated'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Video className="w-4 h-4 text-text-tertiary flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <input
                          className="w-full bg-transparent text-sm text-white font-medium border-b border-transparent hover:border-white/20 focus:border-accent/50 focus:outline-none pb-0.5"
                          value={item.name}
                          onChange={e => updateBulkFile(item.id, { name: e.target.value })}
                          disabled={item.status !== 'pending'}
                          placeholder="Exercise name"
                        />
                        <input
                          className="w-full bg-transparent text-xs text-text-secondary border-b border-transparent hover:border-white/20 focus:border-accent/50 focus:outline-none pb-0.5 mt-0.5"
                          value={item.aliases}
                          onChange={e => updateBulkFile(item.id, { aliases: e.target.value })}
                          disabled={item.status !== 'pending'}
                          placeholder="Aliases (optional, comma-separated)"
                        />
                      </div>
                      {item.status === 'pending' && (
                        <button onClick={() => removeBulkFile(item.id)} className="p-1 text-text-tertiary hover:text-red-400 flex-shrink-0">
                          <XIcon className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {item.status === 'done' && <CheckCircle className="w-4 h-4 text-success flex-shrink-0" />}
                      {item.status === 'error' && <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0" />}
                    </div>
                    {item.status === 'uploading' && (
                      <div className="w-full bg-white/10 rounded-full h-1">
                        <div
                          className="bg-accent h-1 rounded-full transition-all"
                          style={{ width: `${bulkProgress[item.id] ?? 0}%` }}
                        />
                      </div>
                    )}
                    {item.status === 'error' && item.errorMsg && (
                      <p className="text-xs text-red-400">{item.errorMsg}</p>
                    )}
                  </div>
                ))}

                <Button
                  fullWidth
                  onClick={handleBulkUpload}
                  loading={bulkUploading}
                  disabled={bulkUploading || bulkFiles.every(f => f.status !== 'pending')}
                >
                  <Upload className="w-4 h-4" />
                  {bulkUploading
                    ? `Uploading ${bulkFiles.filter(f => f.status === 'done').length} of ${bulkFiles.filter(f => f.status !== 'error').length}…`
                    : `Upload ${bulkFiles.filter(f => f.status === 'pending').length} exercise${bulkFiles.filter(f => f.status === 'pending').length !== 1 ? 's' : ''} as ${bulkCategory}`
                  }
                </Button>
              </div>
            )}
          </Card>

          {/* ── Single add / edit form ────────────────────────────────────────── */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-xs text-text-secondary">Old clips ({exerciseLibrary.length})</p>
            <div className="flex items-center gap-2">
              {exerciseLibrary.some(e => !e.thumbnailUrl) && (
                <Button size="sm" variant="ghost" onClick={() => handleBackfillThumbnails(false)} loading={backfillRunning}>
                  {backfillRunning
                    ? `Generating ${backfillProgress.done}/${backfillProgress.total}…`
                    : `Backfill Thumbnails (${exerciseLibrary.filter(e => !e.thumbnailUrl).length})`}
                </Button>
              )}
              {exerciseLibrary.some(e => e.videoUrl) && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => { if (confirm('Regenerate thumbnails for every video in the library? This replaces existing ones too.')) handleBackfillThumbnails(true); }}
                  loading={backfillRunning}
                  title="Re-captures a frame for every video, including ones that already have a thumbnail — fixes bad/black captures"
                >
                  {backfillRunning
                    ? `Generating ${backfillProgress.done}/${backfillProgress.total}…`
                    : 'Regenerate All Thumbnails'}
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => startEditEx()}>
                <Plus className="w-4 h-4" /> Add Single
              </Button>
            </div>
          </div>

          {showExForm && !editingEx && (
            <div className="p-4 space-y-3 rounded-2xl bg-surface border border-accent/30">
              {renderExerciseForm()}
            </div>
          )}

          {exerciseLibrary.length > 0 && (
            <>
              <div className="relative">
                <Search className="w-4 h-4 text-text-tertiary absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={exSearchQuery}
                  onChange={e => setExSearchQuery(e.target.value)}
                  placeholder="Search exercises by name or alias…"
                  className="w-full bg-surface border border-white/10 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50"
                />
              </div>

              {/* Category chips — counts make miscategorized exercises visible at
                  a glance (a "Cardio" chip with 40 when only 5 belong there is
                  exactly the signal a messy library needs to get curated). */}
              <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
                <button
                  onClick={() => setExCategoryFilter(null)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors flex-shrink-0 ${
                    exCategoryFilter === null ? 'bg-accent text-black' : 'bg-surface-elevated text-text-secondary hover:text-white'
                  }`}
                >
                  All ({exerciseLibrary.length})
                </button>
                {/* Storage filter — the re-upload worklist. Amber rather than
                    the accent colour because this is a "needs action" count,
                    not a category, and it should read as one. */}
                {firebaseHostedCount > 0 && (
                  <button
                    onClick={() => setExCategoryFilter(exCategoryFilter === '__firebase__' ? null : '__firebase__')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors flex-shrink-0 ${
                      exCategoryFilter === '__firebase__' ? 'bg-amber-400 text-black' : 'bg-amber-400/15 text-amber-300 hover:bg-amber-400/25'
                    }`}
                  >
                    On Firebase — re-upload ({firebaseHostedCount})
                  </button>
                )}
                {muscleCategories.map(cat => (
                  <button
                    key={cat}
                    onClick={() => setExCategoryFilter(exCategoryFilter === cat ? null : cat)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors flex-shrink-0 ${
                      exCategoryFilter === cat ? 'bg-accent text-black' : 'bg-surface-elevated text-text-secondary hover:text-white'
                    }`}
                  >
                    {cat} ({exCategoryCounts[cat]})
                  </button>
                ))}
                {uncategorizedCount > 0 && (
                  <button
                    onClick={() => setExCategoryFilter(exCategoryFilter === '__uncategorized__' ? null : '__uncategorized__')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors flex-shrink-0 ${
                      exCategoryFilter === '__uncategorized__' ? 'bg-accent text-black' : 'bg-danger/10 text-danger hover:bg-danger/20'
                    }`}
                  >
                    Uncategorized ({uncategorizedCount})
                  </button>
                )}
              </div>

              <button
                onClick={() => setShowCategoryManager(v => !v)}
                className="text-xs text-accent hover:underline flex items-center gap-1"
              >
                {showCategoryManager ? 'Hide' : 'Manage'} categories &amp; equipment
              </button>

              {showCategoryManager && (
                <Card className="p-4 space-y-4 border border-accent/20">
                  {([
                    ['muscleGroups', 'Muscle Group Categories', muscleCategories, newCategoryInput, setNewCategoryInput] as const,
                    ['equipment', 'Equipment Types', equipmentOptions, newEquipmentInput, setNewEquipmentInput] as const,
                  ]).map(([kind, label, list, inputValue, setInputValue]) => (
                    <div key={kind}>
                      <p className="text-xs font-bold text-text-secondary uppercase tracking-wide mb-2">{label}</p>
                      <div className="flex flex-wrap gap-1.5 mb-2">
                        {list.map(item => (
                          <span key={item} className="pl-3 pr-1.5 py-1.5 rounded-lg text-xs font-bold bg-surface-elevated text-white flex items-center gap-1.5">
                            {item}
                            <button
                              onClick={() => removeCategory(kind, item)}
                              disabled={savingTaxonomy}
                              className="p-0.5 rounded hover:bg-danger/20 hover:text-danger transition-colors disabled:opacity-50"
                              title={`Remove ${item}`}
                            >
                              <XIcon className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                        {list.length === 0 && <p className="text-xs text-text-tertiary">None yet.</p>}
                      </div>
                      <div className="flex gap-2">
                        <input
                          value={inputValue}
                          onChange={e => setInputValue(e.target.value)}
                          onKeyDown={e => { if (e.key === 'Enter') addCategory(kind, inputValue); }}
                          placeholder={`Add a new ${kind === 'muscleGroups' ? 'category' : 'equipment type'}…`}
                          className="flex-1 bg-surface border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50"
                        />
                        <Button size="sm" onClick={() => addCategory(kind, inputValue)} loading={savingTaxonomy} disabled={!inputValue.trim()}>
                          <Plus className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </Card>
              )}
            </>
          )}

          {/* ── Library list ─────────────────────────────────────────────────── */}
          {previewVideo && (
            <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4" onClick={() => setPreviewVideo(null)}>
              <div className="relative w-full max-w-lg" onClick={e => e.stopPropagation()}>
                <button className="absolute -top-8 right-0 text-white" onClick={() => setPreviewVideo(null)}><XIcon className="w-5 h-5" /></button>
                <video src={previewVideo} controls autoPlay crossOrigin="anonymous" className="w-full rounded-xl" />
              </div>
            </div>
          )}

          {libraryLoading ? (
            <div className="space-y-2">{[1,2,3].map(i => <Skeleton key={i} className="h-16 rounded-xl" />)}</div>
          ) : exerciseLibrary.length === 0 ? (
            <Card className="p-8 text-center">
              <Video className="w-8 h-8 text-text-tertiary mx-auto mb-2" />
              <p className="text-text-secondary text-sm">No exercises yet.</p>
              <p className="text-text-tertiary text-xs mt-1">Use bulk upload above to get started.</p>
            </Card>
          ) : filteredExerciseLibrary.length === 0 ? (
            <Card className="p-8 text-center">
              <Search className="w-8 h-8 text-text-tertiary mx-auto mb-2" />
              <p className="text-text-secondary text-sm">
                No exercises
                {exSearchQuery ? ` match "${exSearchQuery}"` : ''}
                {exCategoryFilter === '__uncategorized__' ? ' are uncategorized' : exCategoryFilter ? ` in ${exCategoryFilter}` : ''}.
              </p>
            </Card>
          ) : (
            <div className="space-y-2">
              {filteredExerciseLibrary.map(ex => (
                editingEx?.id === ex.id && showExForm ? (
                  <div key={ex.id} className="p-4 space-y-3 rounded-2xl bg-surface border border-accent/30">
                    {renderExerciseForm()}
                  </div>
                ) : (
                  <Card key={ex.id} className="p-3 flex items-center gap-3">
                    <button
                      onClick={() => setPreviewVideo(ex.videoUrl)}
                      className={`w-12 h-12 rounded-lg flex items-center justify-center flex-shrink-0 relative overflow-hidden transition-colors ${ex.thumbnailUrl ? 'bg-black' : 'bg-white/10 hover:bg-accent/20'}`}
                    >
                      {ex.thumbnailUrl && (
                        // eslint-disable-next-line @next/next/no-img-element -- user/admin-uploaded media from storage; next/image would need every storage host allowlisted
                        <img src={ex.thumbnailUrl} alt={ex.name} className="absolute inset-0 w-full h-full object-cover" />
                      )}
                      <Play className={`w-5 h-5 relative z-10 ${ex.thumbnailUrl ? 'text-white' : 'text-accent'}`} />
                    </button>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <p className="text-sm font-medium text-white truncate">{ex.name}</p>
                        {/* Where this file actually lives, read from its URL —
                            not from the storage-provider setting, which only
                            says where the NEXT upload goes. Anything marked
                            Firebase is billed per GB of egress and dies with
                            that project's billing account, so it is a file to
                            re-upload. */}
                        {(() => {
                          const host = storageHostOf(ex.videoUrl);
                          if (host === 'none') return null;
                          const style = host === 'firebase'
                            ? 'bg-amber-400/15 text-amber-300 border-amber-400/30'
                            : host === 'r2'
                              ? 'bg-emerald-400/10 text-emerald-300 border-emerald-400/25'
                              : 'bg-white/5 text-text-tertiary border-white/10';
                          return (
                            <span
                              title={host === 'firebase'
                                ? 'Stored on Firebase Storage — re-upload this clip so it moves to R2'
                                : host === 'r2' ? 'Stored on Cloudflare R2' : 'Hosted somewhere else'}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold border flex-shrink-0 ${style}`}
                            >
                              {storageHostLabel(host)}
                            </span>
                          );
                        })()}
                      </div>
                      <p className="text-xs text-text-secondary truncate">
                        {[...ex.muscleGroups, ...ex.equipment].join(' · ')}
                      </p>
                      {ex.aliases.length > 0 && (
                        <p className="text-xs text-text-tertiary truncate">Also: {ex.aliases.join(', ')}</p>
                      )}
                    </div>
                    <div className="flex gap-1 flex-shrink-0">
                      <button onClick={() => startEditEx(ex)} className="p-2.5 rounded-lg hover:bg-white/10 transition-colors">
                        <Edit2 className="w-4 h-4 text-text-secondary" />
                      </button>
                      <button onClick={() => handleDeleteEx(ex.id)} className="p-2.5 rounded-lg hover:bg-red-500/20 transition-colors">
                        <Trash2 className="w-4 h-4 text-red-400" />
                      </button>
                    </div>
                  </Card>
                )
              ))}
            </div>
          )}

          <Card className="p-4 border border-white/5">
            <div className="flex items-start gap-3">
              <Sparkles className="w-4 h-4 text-accent mt-0.5 flex-shrink-0" />
              <div>
                <p className="text-sm font-bold text-white">AI Auto-Matching</p>
                <p className="text-xs text-text-secondary mt-0.5">
                  When you generate a program with AI, exercises are automatically matched to your library by name and aliases.
                  Matched exercises will have a demo video attached that clients can watch during their workout.
                </p>
                <p className="text-xs text-text-tertiary mt-2">
                  Tip: the exercise name in the library should match what the AI would name it. Add short aliases (e.g. &quot;side bend&quot;) to catch variations.
                </p>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* ── Analytics — real visitor data from Cloudflare's edge ────────────── */}
      {tab === 'analytics' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <Segmented
              value={analyticsRange}
              onChange={(v) => { if (!analyticsLoading) { setAnalyticsRange(v); loadAnalytics(v); } }}
              options={[
                { id: 'today', label: 'Today' }, { id: 'yesterday', label: 'Yesterday' }, { id: '7d', label: '7 days' },
                { id: '14d', label: '14 days' }, { id: '30d', label: '30 days' },
              ]}
            />
            <p className="text-xs text-text-tertiary">
              Server-side counts from Cloudflare — not affected by ad blockers. Needs a token and Zone ID under Integrations.
            </p>
          </div>

          {analyticsLoading ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">{[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div>
          ) : analyticsError ? (
            <Card className="p-6 text-center">
              <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto mb-2" />
              <p className="text-sm text-white font-bold">Couldn&apos;t load analytics</p>
              <p className="text-xs text-text-secondary mt-1">{analyticsError}</p>
              <Button size="sm" variant="ghost" className="mt-3" onClick={() => loadAnalytics()}>
                <RefreshCw className="w-3.5 h-3.5" /> Retry
              </Button>
            </Card>
          ) : analytics ? (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
                <StatTile label="Page views" value={analytics.totals.pageViews.toLocaleString()}
                  caption={analyticsRange === 'today' ? 'today' : analyticsRange === 'yesterday' ? 'yesterday' : `last ${analytics.rangeDays} days`} />
                <StatTile label="Unique visits" value={analytics.totals.uniques.toLocaleString()}
                  caption="a returning visitor counts once per day" />
                <StatTile label="Total requests" value={analytics.totals.requests.toLocaleString()}
                  caption="pages, images, scripts and API calls" />
                <StatTile label="Threats blocked" value={analytics.totals.threats.toLocaleString()} caption="by Cloudflare, before they reached you" />
              </div>

              {analytics.daily.length > 0 && (
                <Panel title="Daily page views" icon={TrendingUp}
                  action={<span className="text-xs text-text-tertiary">{analytics.daily[0]?.date} → {analytics.daily[analytics.daily.length - 1]?.date}</span>}>
                  <div className="flex items-end gap-1 h-40">
                    {analytics.daily.map((d) => {
                      const max = Math.max(...analytics.daily.map(x => x.pageViews), 1);
                      const pct = Math.max(2, Math.round((d.pageViews / max) * 100));
                      return (
                        <div key={d.date} className="flex-1 flex flex-col items-center justify-end h-full group relative">
                          {/* `opacity` utility, not bg-accent/70 — see the note in git
                              history: the accent variable is a hex, and Tailwind's
                              alpha modifier renders nothing against it. */}
                          <div className="w-full bg-accent opacity-70 group-hover:opacity-100 rounded-t transition-opacity" style={{ height: `${pct}%` }} />
                          <div className="absolute -top-8 hidden group-hover:block bg-black text-white text-[10px] px-2 py-1 rounded whitespace-nowrap z-10">
                            {d.date}: {d.pageViews.toLocaleString()} views
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Panel>
              )}
            </>
          ) : (
            <Card className="p-10 text-center">
              <TrendingUp className="w-10 h-10 text-text-tertiary mx-auto mb-3" />
              <p className="text-white font-bold">No analytics yet</p>
              <p className="text-text-secondary text-sm mt-1">Set up a Cloudflare API token and Zone ID in Integrations to see visitor data here.</p>
            </Card>
          )}
        </div>
      )}

      {/* ── Integrations / API Keys ──────────────────────────────────────────── */}
      {tab === 'integrations' && (
        <div className="space-y-5">
          <Card className="p-4 lg:p-5">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-accent-muted flex items-center justify-center flex-shrink-0"><Shield className="w-4 h-4 text-accent" /></div>
              <div>
                <p className="text-sm font-bold text-white">Keys are encrypted before storage</p>
                <p className="text-xs text-text-secondary mt-0.5">
                  Every key you save here is encrypted (AES-256-GCM) using a master key that lives only on the server —
                  never in this database. Even a full data leak would expose only unreadable ciphertext.
                </p>
              </div>
            </div>
          </Card>

          {/* Storage provider toggle */}
          <Card className="p-4 lg:p-5 space-y-3">
            <h2 className="text-sm font-bold text-white flex items-center gap-2"><Video className="w-4 h-4 text-accent" /> Video storage provider</h2>
            <p className="text-xs text-text-secondary">
              Choose where exercise video uploads go. Cloudflare R2 has no egress fees — recommended once configured below.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => handleSaveStorageProvider('firebase')}
                disabled={savingProvider}
                className={`flex-1 p-3 rounded-xl border text-sm font-medium transition-colors ${
                  storageProvider === 'firebase' ? 'border-accent bg-accent/10 text-white' : 'border-white/10 text-text-secondary hover:bg-white/5'
                }`}
              >
                Firebase Storage
              </button>
              <button
                onClick={() => handleSaveStorageProvider('r2')}
                disabled={savingProvider}
                className={`flex-1 p-3 rounded-xl border text-sm font-medium transition-colors ${
                  storageProvider === 'r2' ? 'border-accent bg-accent/10 text-white' : 'border-white/10 text-text-secondary hover:bg-white/5'
                }`}
              >
                Cloudflare R2 <span className="text-success text-xs">(no egress fees)</span>
              </button>
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <div>
              <h2 className="text-base font-bold text-white">Email sender</h2>
              <p className="text-xs text-text-secondary mt-1">
                Every email, from sign-in codes to broadcasts, goes through the one you pick. The From Address under Resend is used by both. Brevo&apos;s free plan sends 300 a day; a switch takes effect within a minute.
              </p>
            </div>
            <div className="flex gap-2">
              {([['resend', 'Resend'], ['brevo', 'Brevo']] as const).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => handleSaveEmailProvider(id)}
                  disabled={savingEmailProvider}
                  className={`flex-1 p-3 rounded-xl border text-sm font-medium transition-colors ${
                    emailProvider === id ? 'border-accent bg-accent/10 text-white' : 'border-white/10 text-text-secondary hover:bg-white/5'
                  }`}
                >
                  {label}{id === 'brevo' && <span className="text-success text-xs"> (300/day free)</span>}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-text-tertiary">Set the sender&apos;s domain up in the provider first (SPF and DKIM), or mail lands in spam. Use Test Connection on the card below after saving the key.</p>
          </Card>

          {secretsLoading ? (
            <Skeleton className="h-40 rounded-2xl" />
          ) : (
            SECRET_GROUPS.map((group) => {
              const result = testResults[group.service];
              return (
                <Card key={group.service} className="p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-white">{group.title}</h2>
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={testingService === group.service}
                      onClick={() => handleTestService(group.service)}
                    >
                      Test Connection
                    </Button>
                  </div>

                  {result && (
                    <div className={`text-xs p-2 rounded-lg ${result.ok ? 'bg-success/10 text-success' : 'bg-red-500/10 text-red-400'}`}>
                      {result.ok ? '✓ ' : '✗ '}{result.message}
                    </div>
                  )}

                  {group.keys.length === 0 ? (
                    <p className="text-xs text-text-tertiary">Uses your existing Firebase project — no extra keys needed.</p>
                  ) : (
                    <div className="space-y-3">
                      {group.keys.map(({ key, label, placeholder }) => {
                        const status = secretStatuses.find(s => s.key === key);
                        return (
                          <div key={key} className="p-3 bg-surface-elevated rounded-xl border border-white/5">
                            <div className="flex items-center justify-between mb-1.5">
                              <label className="text-xs font-medium text-white">{label}</label>
                              {status?.configured ? (
                                <Badge variant={status.source === 'firestore' ? 'success' : 'info'}>
                                  {status.source === 'firestore' ? `Saved · ${status.masked}` : `Env var · ${status.masked}`}
                                </Badge>
                              ) : (
                                <Badge variant="muted">Not configured</Badge>
                              )}
                            </div>
                            <div className="flex gap-2">
                              <Input
                                type="password"
                                value={secretInputs[key] ?? ''}
                                onChange={e => setSecretInputs(prev => ({ ...prev, [key]: e.target.value }))}
                                placeholder={placeholder || 'Paste new value to replace'}
                              />
                              <Button
                                size="sm"
                                loading={savingSecret === key}
                                disabled={!secretInputs[key]?.trim()}
                                onClick={() => handleSaveSecret(key)}
                              >
                                Save
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Card>
              );
            })
          )}
        </div>
      )}

      {/* ── Leads ─────────────────────────────────────────────────────────────── */}
      {tab === 'leads' && <LeadsPanel />}
      {tab === 'funnel' && <FunnelPanel />}
      {tab === 'retention' && <RetentionPanel />}
      {tab === 'emails' && <EmailsPanel />}

      {/* ── Errors ─────────────────────────────────────────── */}
      {tab === 'errors' && <ErrorsPanel />}

      {/* ── Settings ──────────────────────────────────────────────────────────── */}
      {tab === 'settings' && (
        <div className="space-y-5">
          <Card className="p-4 lg:p-5 space-y-4">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Settings className="w-4 h-4 text-accent" /> App Configuration
            </h2>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-text-secondary mb-1 block">App Name</label>
                <Input value={settingsForm.appName} onChange={e => setSettingsForm(s => ({ ...s, appName: e.target.value }))} placeholder="Warfare Fitness" />
              </div>
              <div>
                <label className="text-xs text-text-secondary mb-1 block">Trainer Name</label>
                <Input value={settingsForm.trainerName} onChange={e => setSettingsForm(s => ({ ...s, trainerName: e.target.value }))} placeholder="Your name" />
              </div>
              <div>
                <label className="text-xs text-text-secondary mb-1 block">Trainer Email</label>
                <Input value={settingsForm.trainerEmail} onChange={e => setSettingsForm(s => ({ ...s, trainerEmail: e.target.value }))} placeholder="you@example.com" />
              </div>
              <div>
                <label className="text-xs text-text-secondary mb-1 block">OpenAI Model</label>
                <Input value={settingsForm.openaiModel} onChange={e => setSettingsForm(s => ({ ...s, openaiModel: e.target.value }))} placeholder="gpt-4o-mini" />
              </div>
              <div>
                <label className="text-xs text-text-secondary mb-1 block">Video Greeting</label>
                <p className="text-xs text-text-tertiary mb-2">Plays automatically after a new user completes onboarding. Upload a file directly (stored via the storage provider configured above — R2 or Firebase), or paste a YouTube/hosted video link instead. Leave blank to skip.</p>
                <div className="flex items-center gap-3 mb-2">
                  {settingsForm.videoGreetingUrl && !getYouTubeEmbedUrl(settingsForm.videoGreetingUrl) && (
                    <video src={settingsForm.videoGreetingUrl} className="w-24 h-16 rounded-xl object-cover border border-white/10 flex-shrink-0 bg-black" muted crossOrigin="anonymous" onError={() => toast.error('Video greeting URL failed to load — it may not be publicly reachable (check R2/storage permissions).', { id: 'preview-video-greeting', duration: 6000 })} />
                  )}
                  <div className="flex flex-col gap-1.5">
                    <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-surface border border-white/10 text-xs font-bold text-white cursor-pointer hover:border-accent/40 transition-colors">
                      <input type="file" accept="video/*" className="hidden" onChange={handleGreetingVideoUpload} disabled={uploadingGreetingVideo} />
                      <Upload className="w-4 h-4" /> {uploadingGreetingVideo ? 'Uploading…' : 'Upload Video'}
                    </label>
                    {settingsForm.videoGreetingUrl && (
                      <button
                        type="button"
                        onClick={() => setSettingsForm(s => ({ ...s, videoGreetingUrl: '' }))}
                        className="text-[11px] text-danger hover:underline text-left"
                      >
                        Remove video
                      </button>
                    )}
                  </div>
                </div>
                <Input value={settingsForm.videoGreetingUrl} onChange={e => setSettingsForm(s => ({ ...s, videoGreetingUrl: e.target.value }))} placeholder="…or paste a YouTube link / hosted video URL" />
              </div>
              <div>
                <label className="text-xs text-text-secondary mb-1 block">Logo / Brand Image</label>
                <p className="text-xs text-text-tertiary mb-2">Replaces the default &quot;W&quot; icon in the header and throughout the app. Square image recommended.</p>
                <div className="flex items-center gap-3">
                  {settingsForm.logoUrl && (
                    // eslint-disable-next-line @next/next/no-img-element -- user/admin-uploaded media from storage; next/image would need every storage host allowlisted
                    <img src={settingsForm.logoUrl} alt="Logo preview" className="w-12 h-12 rounded-xl object-cover border border-white/10 flex-shrink-0" onError={() => toast.error('Logo URL failed to load — it may not be publicly reachable (check R2/storage permissions).', { id: 'preview-logo', duration: 6000 })} />
                  )}
                  <label className="flex-1">
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleLogoUpload}
                    />
                    <span className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-elevated border border-white/10 text-sm text-white hover:border-accent/40 cursor-pointer transition-colors">
                      <Upload className="w-4 h-4" /> {uploadingLogo ? 'Uploading…' : settingsForm.logoUrl ? 'Change Logo' : 'Upload Logo'}
                    </span>
                  </label>
                </div>
              </div>
              <div>
                <label className="text-xs text-text-secondary mb-1 block">Favicon</label>
                <p className="text-xs text-text-tertiary mb-2">The small icon shown in the browser tab and PWA/home-screen icon. Separate from the logo above on purpose — a favicon needs to be simple and square (it gets shrunk down to as little as 16×16px), while the logo can be a larger banner-style image that would turn into an unrecognizable blob at that size. Falls back to the logo, then a default icon, if left blank.</p>
                <div className="flex items-center gap-3">
                  {settingsForm.faviconUrl && (
                    // eslint-disable-next-line @next/next/no-img-element -- user/admin-uploaded media from storage; next/image would need every storage host allowlisted
                    <img src={settingsForm.faviconUrl} alt="Favicon preview" className="w-12 h-12 rounded-xl object-cover border border-white/10 flex-shrink-0 bg-black" onError={() => toast.error('Favicon URL failed to load — it may not be publicly reachable (check R2/storage permissions).', { id: 'preview-favicon', duration: 6000 })} />
                  )}
                  <label className="flex-1">
                    {/* SVG deliberately excluded from `accept` — the presign
                        route rejects image/svg+xml outright (an SVG can carry
                        an embedded script and this bucket is served publicly),
                        so offering it here only produced a confusing hard
                        failure after the admin had already picked a file. */}
                    <input
                      type="file"
                      accept="image/png,image/x-icon,image/vnd.microsoft.icon,image/webp,image/jpeg"
                      className="hidden"
                      onChange={handleFaviconUpload}
                    />
                    <span className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-elevated border border-white/10 text-sm text-white hover:border-accent/40 cursor-pointer transition-colors">
                      <Upload className="w-4 h-4" /> {uploadingFavicon ? 'Uploading…' : settingsForm.faviconUrl ? 'Change Favicon' : 'Upload Favicon'}
                    </span>
                  </label>
                  {settingsForm.faviconUrl && (
                    <button
                      type="button"
                      onClick={async () => {
                        setSettingsForm(s => ({ ...s, faviconUrl: '' }));
                        await setSystemConfig({ faviconUrl: '' }).catch(() => {});
                        toast.success('Favicon removed — falling back to logo/default');
                      }}
                      className="text-xs text-danger hover:underline flex-shrink-0"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
              {/* The words on the onboarding reveal. Defaults come from
                  lib/onboardingIntake; anything typed here replaces them. */}
              <div className="rounded-xl border border-white/10 bg-black/20 p-3 space-y-3">
                <div>
                  <p className="text-sm font-medium text-white">Onboarding reveal copy</p>
                  <p className="text-xs text-text-secondary mt-0.5">The &ldquo;Why $1?&rdquo; paragraph and the &ldquo;What you get&rdquo; list on the page after the quiz. Leave blank to use the built-in text.</p>
                </div>
                <label className="block text-[11px] text-text-tertiary">
                  Why the price
                  <textarea rows={3} value={settingsForm.onboardingCopy.whyPrice} placeholder={DEFAULT_WHY_PRICE}
                    onChange={(e) => setSettingsForm((f) => ({ ...f, onboardingCopy: { ...f.onboardingCopy, whyPrice: e.target.value } }))}
                    className="mt-1 w-full bg-surface border border-white/10 rounded-lg px-2.5 py-2 text-sm text-white placeholder:text-text-tertiary/50 focus:outline-none focus:border-accent/50" />
                </label>
                <div className="space-y-2">
                  <p className="text-[11px] text-text-tertiary">What you get (title, then one line). Empty rows are dropped.</p>
                  {(settingsForm.onboardingCopy.offerStack.length ? settingsForm.onboardingCopy.offerStack : DEFAULT_OFFER_STACK).map((row, i) => {
                    const editing = settingsForm.onboardingCopy.offerStack.length > 0;
                    return (
                      <div key={i} className="grid grid-cols-1 sm:grid-cols-[1fr_2fr] gap-2">
                        <input value={row.title} placeholder="Title" readOnly={!editing}
                          onChange={(e) => setSettingsForm((f) => { const st = [...f.onboardingCopy.offerStack]; st[i] = { ...st[i], title: e.target.value }; return { ...f, onboardingCopy: { ...f.onboardingCopy, offerStack: st } }; })}
                          className={`bg-surface border border-white/10 rounded-lg px-2.5 py-2 text-sm text-white ${editing ? '' : 'opacity-60'}`} />
                        <input value={row.body} placeholder="One line" readOnly={!editing}
                          onChange={(e) => setSettingsForm((f) => { const st = [...f.onboardingCopy.offerStack]; st[i] = { ...st[i], body: e.target.value }; return { ...f, onboardingCopy: { ...f.onboardingCopy, offerStack: st } }; })}
                          className={`bg-surface border border-white/10 rounded-lg px-2.5 py-2 text-sm text-white ${editing ? '' : 'opacity-60'}`} />
                      </div>
                    );
                  })}
                  <div className="flex gap-3">
                    {settingsForm.onboardingCopy.offerStack.length === 0 ? (
                      <button type="button" className="text-xs text-accent hover:underline"
                        onClick={() => setSettingsForm((f) => ({ ...f, onboardingCopy: { ...f.onboardingCopy, offerStack: DEFAULT_OFFER_STACK.map((r) => ({ ...r })) } }))}>
                        Edit this list
                      </button>
                    ) : (
                      <>
                        <button type="button" className="text-xs text-accent hover:underline"
                          onClick={() => setSettingsForm((f) => ({ ...f, onboardingCopy: { ...f.onboardingCopy, offerStack: [...f.onboardingCopy.offerStack, { title: '', body: '' }] } }))}>
                          Add a row
                        </button>
                        <button type="button" className="text-xs text-text-tertiary hover:text-white"
                          onClick={() => setSettingsForm((f) => ({ ...f, onboardingCopy: { ...f.onboardingCopy, offerStack: [] } }))}>
                          Reset to built-in
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-text-tertiary">Preview of what members will read: &ldquo;{revealCopy({ onboardingCopy: settingsForm.onboardingCopy }).whyPrice.slice(0, 120)}…&rdquo;</p>
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-white">PWA Install Banner</p>
                  <p className="text-xs text-text-secondary mt-0.5">Show &ldquo;Add to Home Screen&rdquo; prompt to users. Snoozed for 30 days after dismissal.</p>
                </div>
                <button
                  onClick={() => setSettingsForm(s => ({ ...s, pwaInstallBannerEnabled: !s.pwaInstallBannerEnabled }))}
                  className={`w-11 h-6 rounded-full transition-colors relative flex-shrink-0 ${settingsForm.pwaInstallBannerEnabled ? 'bg-accent' : 'bg-surface-elevated'}`}
                >
                  <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${settingsForm.pwaInstallBannerEnabled ? 'left-6' : 'left-1'}`} />
                </button>
              </div>
              {/* Store listings. While a URL is empty every "Get the app" button
                  for that store stays hidden (dashboard card, download page,
                  welcome email, landing footer), so nothing points at a listing
                  that is not live yet. */}
              <div className="space-y-2">
                <p className="text-sm font-medium text-white">Native app store links</p>
                <p className="text-xs text-text-secondary">Paste the listing URL once the store has approved the app. Leave empty to hide that store&apos;s buttons.</p>
                <input
                  value={settingsForm.androidAppUrl}
                  onChange={(e) => setSettingsForm(s => ({ ...s, androidAppUrl: e.target.value.trim() }))}
                  placeholder="Google Play: https://play.google.com/store/apps/details?id=com.warfarefitness.app"
                  className="w-full bg-surface border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50"
                />
                <input
                  value={settingsForm.iosAppUrl}
                  onChange={(e) => setSettingsForm(s => ({ ...s, iosAppUrl: e.target.value.trim() }))}
                  placeholder="App Store: https://apps.apple.com/app/id…"
                  className="w-full bg-surface border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50"
                />
              </div>
              {/* The email funnel, one switch per sequence. Copy and timing
                  are fixed in lib/emailSequences; this is on/off. Every
                  email carries a one-click unsubscribe, and nothing sends
                  to anyone who has used one. */}
              {(Object.values(SEQUENCES)).map((seq) => (
                <div key={seq.key} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">Email: {seq.label}</p>
                    <p className="text-xs text-text-secondary mt-0.5">{seq.description} Sends at {seq.steps.map((s) => (s.hours !== undefined ? `${s.hours}h` : `day ${s.day}`)).join(', ')}.</p>
                  </div>
                  <button
                    onClick={() => setSettingsForm(s => ({ ...s, emailSequences: { ...s.emailSequences, [seq.key]: !s.emailSequences[seq.key] } }))}
                    aria-pressed={settingsForm.emailSequences[seq.key]}
                    className={`w-11 h-6 rounded-full transition-colors relative flex-shrink-0 ${settingsForm.emailSequences[seq.key] ? 'bg-accent' : 'bg-surface-elevated'}`}
                  >
                    <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${settingsForm.emailSequences[seq.key] ? 'left-6' : 'left-1'}`} />
                  </button>
                </div>
              ))}
              {/* Three columns only once there's room for them. On a phone
                  these were three ~100px cells whose labels wrapped to
                  different line counts ("Barcode Scans / Day" over two lines,
                  "Meal Ideas / Day" over one), which left the three number
                  inputs sitting at three different heights. items-end keeps
                  the inputs on one baseline at sm+ even if a label still
                  wraps at some width. */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                <div>
                  <label className="text-xs text-text-secondary mb-1 block">Barcode Scans / Day</label>
                  <input
                    type="number"
                    min="1"
                    value={settingsForm.barcodeScanDailyLimit}
                    onChange={e => setSettingsForm(s => ({ ...s, barcodeScanDailyLimit: parseInt(e.target.value) || 20 }))}
                    className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-accent/50"
                  />
                </div>
                <div>
                  <label className="text-xs text-text-secondary mb-1 block">Food Analyses / Day</label>
                  <input
                    type="number"
                    min="1"
                    value={settingsForm.foodAnalysisDailyLimit}
                    onChange={e => setSettingsForm(s => ({ ...s, foodAnalysisDailyLimit: parseInt(e.target.value) || 20 }))}
                    className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-accent/50"
                  />
                </div>
                <div>
                  <label className="text-xs text-text-secondary mb-1 block">Meal Ideas / Day</label>
                  <input
                    type="number"
                    min="1"
                    value={settingsForm.mealIdeasDailyLimit}
                    onChange={e => setSettingsForm(s => ({ ...s, mealIdeasDailyLimit: parseInt(e.target.value) || 15 }))}
                    className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-accent/50"
                  />
                </div>
                <div>
                  <label className="text-xs text-text-secondary mb-1 block">Community Uploads / Day</label>
                  <input
                    type="number"
                    min="1"
                    value={settingsForm.communityUploadsDailyLimit}
                    onChange={e => setSettingsForm(s => ({ ...s, communityUploadsDailyLimit: parseInt(e.target.value) || 20 }))}
                    className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-accent/50"
                  />
                </div>
              </div>
              <p className="text-xs text-text-tertiary -mt-2">Per-member daily caps. The first three protect paid API usage (OpenAI, OpenFoodFacts); the last is photos and clips posted to the community, all channels combined. Text posts are never capped.</p>
              {/* Per-user caps bound what any ONE person can spend. This bounds
                  the total, which is the only place a bad day costs real money. */}
              <div className="pt-3 mt-1 border-t border-white/8">
                <label className="text-xs text-text-secondary mb-1 block">App-Wide AI Calls / Day</label>
                <input
                  type="number"
                  min="0"
                  value={settingsForm.aiOrgDailyLimit}
                  onChange={e => setSettingsForm(s => ({ ...s, aiOrgDailyLimit: Math.max(0, parseInt(e.target.value) || 0) }))}
                  className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-accent/50"
                />
                <p className="text-xs text-text-tertiary mt-1.5">
                  Total AI calls across all users per day. Always on — leaving it at 0 applies the
                  default of {DEFAULT_ORG_DAILY_LIMIT.toLocaleString()}. Past the ceiling, AI features
                  show &ldquo;paused for today&rdquo; instead of failing with an error when your OpenAI
                  balance runs out. Set it very high if you genuinely want no practical ceiling.
                </p>
                {orgAiUsage && (
                  <div className="mt-3 p-3 rounded-xl bg-surface border border-white/8">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-text-secondary">Today ({orgAiUsage.date})</span>
                      <span className="font-mono text-white">
                        {orgAiUsage.used}{orgAiUsage.limit > 0 ? ` / ${orgAiUsage.limit}` : ''} calls
                      </span>
                    </div>
                    {orgAiUsage.limit > 0 && (
                      <div className="mt-2 h-1.5 rounded-full bg-white/8 overflow-hidden">
                        <div
                          className={`h-full ${orgAiUsage.used >= orgAiUsage.limit ? 'bg-danger' : orgAiUsage.used / orgAiUsage.limit > 0.8 ? 'bg-yellow-400' : 'bg-accent'}`}
                          style={{ width: `${Math.min(100, (orgAiUsage.used / orgAiUsage.limit) * 100)}%` }}
                        />
                      </div>
                    )}
                    {Object.keys(orgAiUsage.byFeature ?? {}).length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                        {Object.entries(orgAiUsage.byFeature).map(([f, n]) => (
                          <span key={f} className="text-[11px] text-text-tertiary">{f}: <span className="text-text-secondary">{n}</span></span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
            <Button onClick={handleSaveSettings} loading={savingSettings} fullWidth>Save Configuration</Button>
          </Card>

          {/* Backups */}
          <Card className="p-4 lg:p-5 space-y-3">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Shield className="w-4 h-4 text-accent" /> Backups
            </h2>
            <p className="text-xs text-text-secondary">
              Exports every collection (users, workouts, meals, messages, PR posts, progress photos, and more) to a single JSON file.
              {' '}Uploaded to Cloudflare R2 if configured under Integrations — otherwise saved locally on this server, which protects against a bad deploy or an accidental deletion, but <strong className="text-white">not</strong> against losing the server itself. Configure R2 for real off-server disaster recovery.
            </p>
            <Button onClick={handleRunBackup} loading={runningBackup} variant="secondary" fullWidth>
              <Download className="w-4 h-4" /> Run Backup Now
            </Button>
            {lastBackupResult && (
              <p className="text-xs text-text-tertiary">
                Last backup: {lastBackupResult.collections} collections, {(lastBackupResult.sizeBytes / 1024).toFixed(0)}KB → {lastBackupResult.location}
              </p>
            )}
            <p className="text-[11px] text-text-tertiary">
              To automate daily backups, add a cron job on the server: <code className="bg-surface px-1 py-0.5 rounded">curl -X POST https://yourdomain.com/api/admin/backup -H &quot;Authorization: Bearer $CRON_SECRET&quot;</code>
            </p>
            {/* A backup nobody knows how to restore is not a backup. The
                Restore tab is the real home for this; keep a pointer here
                because this card is where you land when thinking about it. */}
            <button onClick={() => setTab('restore')} className="text-xs text-accent hover:underline text-left">
              Restore from a backup →
            </button>
          </Card>

          {/* Landing Page */}
          <Card className="p-4 lg:p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Rocket className="w-4 h-4 text-accent" /> Landing Page
              </h2>
              <a href="/" target="_blank" rel="noreferrer" className="text-xs text-accent hover:underline">Preview ↗</a>
            </div>
            <p className="text-xs text-text-secondary">
              Customize your public homepage — this stays exactly as you set it across every app update, since it&apos;s stored here, not in code. Use <code className="bg-black/30 px-1 rounded">{'{appName}'}</code> in the subheadline to insert your app name automatically.
            </p>

            <div>
              <label className="text-xs text-text-secondary mb-1 block">Hero Background Image (optional)</label>
              <p className="text-[11px] text-text-tertiary mb-2">Shows behind the headline, blended into the dark background. Best results: a tall portrait-orientation photo with the subject roughly centered — it gets cropped differently on mobile vs desktop.</p>
              <div className="flex items-center gap-3">
                {landingForm.heroImageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element -- user/admin-uploaded media from storage; next/image would need every storage host allowlisted
                  <img src={landingForm.heroImageUrl} alt="Hero preview" className="w-16 h-20 rounded-xl object-cover border border-white/10 flex-shrink-0" onError={() => toast.error('Hero image URL failed to load — it may not be publicly reachable (check R2/storage permissions).', { id: 'preview-hero-image', duration: 6000 })} />
                )}
                <div className="flex flex-col gap-1.5">
                  <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-surface border border-white/10 text-xs font-bold text-white cursor-pointer hover:border-accent/40 transition-colors">
                    <input type="file" accept="image/*" className="hidden" onChange={handleHeroImageUpload} disabled={uploadingHeroImage} />
                    <Upload className="w-4 h-4" /> {uploadingHeroImage ? 'Uploading…' : landingForm.heroImageUrl ? 'Change Image' : 'Upload Image'}
                  </label>
                  {landingForm.heroImageUrl && (
                    <button
                      type="button"
                      onClick={() => setLandingForm(f => ({ ...f, heroImageUrl: '' }))}
                      className="text-[11px] text-danger hover:underline text-left"
                    >
                      Remove image
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div>
              <label className="text-xs text-text-secondary mb-1 block">Demo Video (optional)</label>
              <p className="text-[11px] text-text-tertiary mb-2">A short walkthrough of the app. Adds a &quot;Watch Demo&quot; link near the hero CTA that opens it in a lightbox — visitors who want proof before signing up can see the product working without leaving the page.</p>
              <div className="flex items-center gap-3">
                {landingForm.heroDemoVideoUrl && (
                  <video src={landingForm.heroDemoVideoUrl} className="w-24 h-16 rounded-xl object-cover border border-white/10 flex-shrink-0 bg-black" muted crossOrigin="anonymous" onError={() => toast.error('Demo video URL failed to load — it may not be publicly reachable (check R2/storage permissions).', { id: 'preview-hero-demo-video', duration: 6000 })} />
                )}
                <div className="flex flex-col gap-1.5">
                  <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-surface border border-white/10 text-xs font-bold text-white cursor-pointer hover:border-accent/40 transition-colors">
                    <input type="file" accept="video/*" className="hidden" onChange={handleDemoVideoUpload} disabled={uploadingDemoVideo} />
                    <Upload className="w-4 h-4" /> {uploadingDemoVideo ? 'Uploading…' : landingForm.heroDemoVideoUrl ? 'Change Video' : 'Upload Video'}
                  </label>
                  {landingForm.heroDemoVideoUrl && (
                    <button
                      type="button"
                      onClick={() => setLandingForm(f => ({ ...f, heroDemoVideoUrl: '' }))}
                      className="text-[11px] text-danger hover:underline text-left"
                    >
                      Remove video
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div>
              <label className="text-xs text-text-secondary mb-1 block">App Screenshots (optional)</label>
              <p className="text-[11px] text-text-tertiary mb-2">Real in-app screenshots shown in a &quot;See It In Action&quot; gallery on the landing page. Upload several at once — order here is the order they appear.</p>
              {landingForm.screenshotUrls && landingForm.screenshotUrls.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-2">
                  {landingForm.screenshotUrls.map((url, i) => (
                    <div key={url + i} className="relative flex-shrink-0">
                      {/* eslint-disable-next-line @next/next/no-img-element -- user/admin-uploaded media from storage; next/image would need every storage host allowlisted */}
                      <img src={url} alt={`Screenshot ${i + 1}`} className="w-16 h-32 rounded-xl object-cover border border-white/10" />
                      <button
                        type="button"
                        onClick={() => setLandingForm(f => ({ ...f, screenshotUrls: (f.screenshotUrls ?? []).filter((_, idx) => idx !== i) }))}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-danger rounded-full flex items-center justify-center"
                        aria-label={`Remove screenshot ${i + 1}`}
                      >
                        <XIcon className="w-3 h-3 text-white" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-surface border border-white/10 text-xs font-bold text-white cursor-pointer hover:border-accent/40 transition-colors">
                <input type="file" accept="image/*" multiple className="hidden" onChange={handleScreenshotsUpload} disabled={uploadingScreenshots} />
                <Upload className="w-4 h-4" /> {uploadingScreenshots ? 'Uploading…' : 'Add Screenshots'}
              </label>
            </div>

            <div>
              <label className="text-xs text-text-secondary mb-1 block">Member Transformation Photos (optional)</label>
              <p className="text-[11px] text-text-tertiary mb-2">
                Real member photos only — this section stays hidden on the landing page until at least one is added here. Visual proof converts far better than copy alone in this niche, so it&apos;s worth adding as soon as you have any real ones.
              </p>
              {landingForm.transformationPhotos && landingForm.transformationPhotos.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-2">
                  {landingForm.transformationPhotos.map((p, i) => (
                    <div key={p.imageUrl + i} className="relative bg-surface-elevated rounded-xl p-2 space-y-2">
                      <div className="relative">
                        {/* eslint-disable-next-line @next/next/no-img-element -- user/admin-uploaded media from storage; next/image would need every storage host allowlisted */}
                        <img src={p.imageUrl} alt={`Transformation ${i + 1}`} className="w-full aspect-[3/4] rounded-lg object-cover border border-white/10" />
                        <button
                          type="button"
                          onClick={() => removeTransformationPhoto(i)}
                          className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-danger rounded-full flex items-center justify-center"
                          aria-label={`Remove transformation photo ${i + 1}`}
                        >
                          <XIcon className="w-3 h-3 text-white" />
                        </button>
                      </div>
                      <Input
                        value={p.caption ?? ''}
                        onChange={e => updateTransformationPhoto(i, { caption: e.target.value })}
                        placeholder="Caption (optional)"
                        className="text-xs"
                      />
                    </div>
                  ))}
                </div>
              )}
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-surface border border-white/10 text-xs font-bold text-white cursor-pointer hover:border-accent/40 transition-colors">
                <input type="file" accept="image/*" multiple className="hidden" onChange={handleTransformationPhotosUpload} disabled={uploadingTransformationPhotos} />
                <Upload className="w-4 h-4" /> {uploadingTransformationPhotos ? 'Uploading…' : 'Add Photos'}
              </label>
            </div>
            <div>
              <label className="text-xs text-text-secondary mb-1 block">Badge Text (above headline)</label>
              <Input value={landingForm.badgeText} onChange={e => setLandingForm(f => ({ ...f, badgeText: e.target.value }))} placeholder="Your coach. Your plan. Your results." />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-text-secondary mb-1 block">Headline — Line 1</label>
                <Input value={landingForm.headlineLine1} onChange={e => setLandingForm(f => ({ ...f, headlineLine1: e.target.value }))} />
              </div>
              <div>
                <label className="text-xs text-text-secondary mb-1 block">Headline — Line 2 (accent color)</label>
                <Input value={landingForm.headlineLine2} onChange={e => setLandingForm(f => ({ ...f, headlineLine2: e.target.value }))} />
              </div>
            </div>
            <div>
              <label className="text-xs text-text-secondary mb-1 block">Subheadline</label>
              <textarea
                value={landingForm.subheadline}
                onChange={e => setLandingForm(f => ({ ...f, subheadline: e.target.value }))}
                rows={3}
                className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50 resize-none"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-text-secondary mb-1 block">Primary Button Label</label>
                <Input value={landingForm.ctaPrimaryLabel} onChange={e => setLandingForm(f => ({ ...f, ctaPrimaryLabel: e.target.value }))} placeholder="Get Started" />
              </div>
              <div>
                <label className="text-xs text-text-secondary mb-1 block">Secondary Button Label</label>
                <Input value={landingForm.ctaSecondaryLabel} onChange={e => setLandingForm(f => ({ ...f, ctaSecondaryLabel: e.target.value }))} placeholder="Sign In" />
              </div>
            </div>

            <div>
              <label className="text-xs text-text-secondary mb-2 block">Feature Highlights</label>
              <div className="space-y-2">
                {landingForm.features.map((f, i) => (
                  <div key={i} className="p-3 bg-surface-elevated rounded-xl space-y-2">
                    <div className="flex items-center gap-2">
                      <Input
                        value={f.title}
                        onChange={e => updateLandingFeature(i, { title: e.target.value })}
                        placeholder={`Feature ${i + 1} title`}
                        className="flex-1"
                      />
                      <Button variant="ghost" size="sm" onClick={() => removeLandingFeature(i)}>
                        Remove
                      </Button>
                    </div>
                    <textarea
                      value={f.desc}
                      onChange={e => updateLandingFeature(i, { desc: e.target.value })}
                      rows={2}
                      placeholder="One-sentence benefit"
                      className="w-full bg-surface border border-white/10 rounded-lg px-3 py-2 text-xs text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50 resize-none"
                    />
                    {/* Tags the feature on the landing page with the plan it
                        needs. Leave blank for anything every paid plan
                        includes; fill it in for a higher-tier feature so an
                        entry-plan buyer is not sold something they will be
                        locked out of on their first sign-in. */}
                    <Input
                      value={f.tierNote ?? ''}
                      onChange={e => updateLandingFeature(i, { tierNote: e.target.value })}
                      placeholder="Plan tag — e.g. Vanguard (leave blank if in every plan)"
                      className="text-xs"
                    />
                  </div>
                ))}
                <Button variant="ghost" size="sm" onClick={addLandingFeature}>
                  + Add Feature
                </Button>
              </div>
            </div>

            <div>
              <label className="text-xs text-text-secondary mb-1 block">&ldquo;What It Replaces&rdquo; Comparison</label>
              <p className="text-[11px] text-text-tertiary mb-2 leading-relaxed">
                The separate apps a member would otherwise pay for, at each vendor&apos;s listed monthly price.
                These are claims about other companies — enter the price they actually publish, keep every
                row in the same currency as your plans so the total and saving can be shown, and update the
                &ldquo;as of&rdquo; line whenever you change a number.
              </p>
              <label className="flex items-center gap-2 text-xs text-white mb-3">
                <input
                  type="checkbox"
                  checked={landingForm.stackComparison?.enabled !== false}
                  onChange={e => setStack({ enabled: e.target.checked })}
                />
                Show this section on the landing page
              </label>
              <div className="space-y-2 mb-3">
                <Input
                  value={landingForm.stackComparison?.heading ?? ''}
                  onChange={e => setStack({ heading: e.target.value })}
                  placeholder="Heading — e.g. Four subscriptions. Or one."
                />
                <Input
                  value={landingForm.stackComparison?.subheading ?? ''}
                  onChange={e => setStack({ subheading: e.target.value })}
                  placeholder="One line under the heading"
                  className="text-xs"
                />
              </div>
              <div className="space-y-2">
                {stackRows().map((r, i) => (
                  <div key={i} className="bg-surface-elevated border border-white/8 rounded-xl p-3 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <Input
                        value={r.name}
                        onChange={e => updateStackRow(i, { name: e.target.value })}
                        placeholder="App — e.g. MyFitnessPal Premium"
                      />
                      <Input
                        value={r.replaces}
                        onChange={e => updateStackRow(i, { replaces: e.target.value })}
                        placeholder="What it's for — e.g. Calorie tracking"
                        className="text-xs"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        value={Number.isFinite(r.pricePerMonth) ? String(r.pricePerMonth) : ''}
                        onChange={e => updateStackRow(i, { pricePerMonth: parseFloat(e.target.value) || 0 })}
                        placeholder="Price per month"
                        className="w-32 min-w-0"
                      />
                      <Input
                        value={r.currency}
                        onChange={e => updateStackRow(i, { currency: e.target.value.toUpperCase().slice(0, 3) })}
                        placeholder="USD"
                        className="w-20 min-w-0 uppercase"
                      />
                      <Button variant="ghost" size="sm" onClick={() => removeStackRow(i)} className="ml-auto">
                        Remove
                      </Button>
                    </div>
                  </div>
                ))}
                <Button variant="ghost" size="sm" onClick={addStackRow}>
                  + Add App
                </Button>
              </div>
              <Input
                value={landingForm.stackComparison?.asOf ?? ''}
                onChange={e => setStack({ asOf: e.target.value })}
                placeholder="Small print — e.g. Vendor list prices as of September 2026."
                className="text-xs mt-3"
              />
            </div>

            <div>
              <label className="text-xs text-text-secondary mb-2 block">Social Proof Line Items</label>
              <div className="space-y-2">
                {landingForm.socialProof.map((line, i) => (
                  <Input key={i} value={line} onChange={e => updateSocialProof(i, e.target.value)} placeholder={`Line ${i + 1}`} />
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs text-text-secondary mb-2 block">Motivational Quote</label>
              <div className="space-y-2">
                <textarea
                  value={landingForm.quoteText}
                  onChange={e => setLandingForm(f => ({ ...f, quoteText: e.target.value }))}
                  rows={2}
                  placeholder="The only bad workout is the one that didn't happen."
                  className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50 resize-none"
                />
                <Input
                  value={landingForm.quoteAuthor}
                  onChange={e => setLandingForm(f => ({ ...f, quoteAuthor: e.target.value }))}
                  placeholder="Attribution (optional, e.g. a name or leave generic)"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs text-text-secondary block">Testimonials</label>
                <button onClick={addTestimonial} className="flex items-center gap-1 text-xs text-accent font-medium">
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </div>
              <p className="text-xs text-text-tertiary mb-2">
                Real quotes only — this section stays hidden on the landing page until at least one is added here.
              </p>
              <div className="space-y-2">
                {(landingForm.testimonials ?? []).map((t, i) => (
                  <div key={i} className="p-3 bg-surface-elevated rounded-xl space-y-2">
                    <div className="flex items-center gap-2">
                      <Input
                        value={t.name}
                        onChange={e => updateTestimonial(i, { name: e.target.value })}
                        placeholder="Member name"
                        className="flex-1"
                      />
                      <button onClick={() => removeTestimonial(i)} className="p-2 text-text-tertiary hover:text-danger transition-colors flex-shrink-0">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <textarea
                      value={t.quote}
                      onChange={e => updateTestimonial(i, { quote: e.target.value })}
                      rows={2}
                      placeholder="What they actually said"
                      className="w-full bg-surface border border-white/10 rounded-lg px-3 py-2 text-xs text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50 resize-none"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs text-text-secondary mb-1 block">Programs to show on landing page</label>
              <Input
                type="number"
                min="0"
                value={landingForm.programsToShow || ''}
                onChange={e => setLandingForm(f => ({ ...f, programsToShow: parseInt(e.target.value, 10) || 0 }))}
                placeholder="0 = show all"
              />
              <p className="text-xs text-text-tertiary mt-1">Limits the Programs section to this many cards. Leave at 0 to show every published program.</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-text-secondary mb-1 block">Final CTA Headline</label>
                <Input value={landingForm.finalCtaHeadline} onChange={e => setLandingForm(f => ({ ...f, finalCtaHeadline: e.target.value }))} />
              </div>
              <div>
                <label className="text-xs text-text-secondary mb-1 block">Final CTA Subtext</label>
                <Input value={landingForm.finalCtaSubtext} onChange={e => setLandingForm(f => ({ ...f, finalCtaSubtext: e.target.value }))} />
              </div>
            </div>

            <div className="flex gap-2">
              <Button variant="ghost" onClick={handleResetLanding}>Reset to Default</Button>
              <Button onClick={handleSaveLanding} loading={savingLanding} fullWidth>Save Landing Page</Button>
            </div>
          </Card>

          {/* B2B (/trainers) Landing Page */}
          <Card className="p-4 lg:p-5 space-y-4">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Rocket className="w-4 h-4 text-accent" /> B2B Landing Page (/trainers)
            </h2>
            <p className="text-xs text-text-secondary">
              A separate landing page pitching the white-label offer to trainers/gym owners — linked from the main site&apos;s nav as &quot;For Trainers&quot;.
            </p>

            <div>
              <label className="text-xs text-text-secondary mb-1 block">Hero Image</label>
              <div className="flex items-center gap-3">
                {b2bForm.heroImageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element -- user/admin-uploaded media from storage; next/image would need every storage host allowlisted
                  <img src={b2bForm.heroImageUrl} alt="Hero preview" className="w-16 h-20 rounded-xl object-cover border border-white/10 flex-shrink-0" onError={() => toast.error('B2B hero image URL failed to load — it may not be publicly reachable (check R2/storage permissions).', { id: 'preview-b2b-hero-image', duration: 6000 })} />
                )}
                <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-surface-elevated border border-border text-xs font-medium text-white cursor-pointer">
                  <input type="file" accept="image/*" className="hidden" onChange={handleB2bHeroImageUpload} disabled={uploadingB2bHero} />
                  <Upload className="w-4 h-4" /> {uploadingB2bHero ? 'Uploading…' : b2bForm.heroImageUrl ? 'Change Image' : 'Upload Image'}
                </label>
                {b2bForm.heroImageUrl && (
                  <button onClick={() => setB2bForm(f => ({ ...f, heroImageUrl: '' }))} className="text-xs text-danger">Remove</button>
                )}
              </div>
            </div>

            <div>
              <label className="text-xs text-text-secondary mb-1 block">Hero Demo Video (optional — shown as a &quot;Watch Demo&quot; player instead of the static image)</label>
              <div className="flex items-center gap-3">
                {b2bForm.heroDemoVideoUrl && (
                  <video src={b2bForm.heroDemoVideoUrl} className="w-24 h-16 rounded-xl object-cover border border-white/10 flex-shrink-0 bg-black" muted crossOrigin="anonymous" onError={() => toast.error('B2B demo video URL failed to load — it may not be publicly reachable (check R2/storage permissions).', { id: 'preview-b2b-hero-demo-video', duration: 6000 })} />
                )}
                <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-surface-elevated border border-border text-xs font-medium text-white cursor-pointer">
                  <input type="file" accept="video/*" className="hidden" onChange={handleB2bVideoUpload} disabled={uploadingB2bVideo} />
                  <Upload className="w-4 h-4" /> {uploadingB2bVideo ? 'Uploading…' : b2bForm.heroDemoVideoUrl ? 'Change Video' : 'Upload Video'}
                </label>
                {b2bForm.heroDemoVideoUrl && (
                  <button onClick={() => setB2bForm(f => ({ ...f, heroDemoVideoUrl: '' }))} className="text-xs text-danger">Remove</button>
                )}
              </div>
            </div>

            <div>
              <label className="text-xs text-text-secondary mb-1 block">Badge Text</label>
              <Input value={b2bForm.badgeText} onChange={e => setB2bForm(f => ({ ...f, badgeText: e.target.value }))} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-text-secondary mb-1 block">Headline (line 1)</label>
                <Input value={b2bForm.headlineLine1} onChange={e => setB2bForm(f => ({ ...f, headlineLine1: e.target.value }))} />
              </div>
              <div>
                <label className="text-xs text-text-secondary mb-1 block">Headline (line 2, accent color)</label>
                <Input value={b2bForm.headlineLine2} onChange={e => setB2bForm(f => ({ ...f, headlineLine2: e.target.value }))} />
              </div>
            </div>
            <div>
              <label className="text-xs text-text-secondary mb-1 block">Subheadline</label>
              <textarea
                className="w-full bg-surface-elevated border border-border rounded-xl px-3.5 py-2.5 text-sm text-white resize-none"
                rows={2}
                value={b2bForm.subheadline}
                onChange={e => setB2bForm(f => ({ ...f, subheadline: e.target.value }))}
              />
            </div>
            <div>
              <label className="text-xs text-text-secondary mb-1 block">CTA Button Label</label>
              <Input value={b2bForm.ctaPrimaryLabel} onChange={e => setB2bForm(f => ({ ...f, ctaPrimaryLabel: e.target.value }))} placeholder="Book a Demo" />
            </div>

            <div>
              <label className="text-xs text-text-secondary mb-2 block">Reasons to Choose Us</label>
              <div className="space-y-2">
                {b2bForm.reasons.map((r, i) => (
                  <div key={i} className="flex gap-2">
                    <div className="flex-1 space-y-1.5">
                      <Input
                        value={r.title}
                        onChange={e => setB2bForm(f => ({ ...f, reasons: f.reasons.map((x, idx) => idx === i ? { ...x, title: e.target.value } : x) }))}
                        placeholder="Title"
                      />
                      <Input
                        value={r.desc}
                        onChange={e => setB2bForm(f => ({ ...f, reasons: f.reasons.map((x, idx) => idx === i ? { ...x, desc: e.target.value } : x) }))}
                        placeholder="Description"
                      />
                    </div>
                    <button onClick={() => setB2bForm(f => ({ ...f, reasons: f.reasons.filter((_, idx) => idx !== i) }))} className="text-danger self-start mt-2">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <Button variant="ghost" size="sm" onClick={() => setB2bForm(f => ({ ...f, reasons: [...f.reasons, { title: '', desc: '' }] }))}>
                  <Plus className="w-3.5 h-3.5" /> Add Reason
                </Button>
              </div>
            </div>

            <div>
              <label className="text-xs text-text-secondary mb-1 block">PWA Section Headline</label>
              <Input value={b2bForm.pwaHeadline} onChange={e => setB2bForm(f => ({ ...f, pwaHeadline: e.target.value }))} placeholder="This isn't a website. It's a real app." />
            </div>
            <div>
              <label className="text-xs text-text-secondary mb-1 block">PWA Section Subheadline</label>
              <textarea
                className="w-full bg-surface-elevated border border-border rounded-xl px-3.5 py-2.5 text-sm text-white resize-none"
                rows={2}
                value={b2bForm.pwaSubheadline}
                onChange={e => setB2bForm(f => ({ ...f, pwaSubheadline: e.target.value }))}
              />
            </div>
            <div>
              <label className="text-xs text-text-secondary mb-2 block">App Store vs Our PWA Comparison</label>
              <div className="space-y-2">
                {b2bForm.pwaPoints.map((row, i) => (
                  <div key={i} className="flex gap-2">
                    <div className="flex-1 grid grid-cols-3 gap-1.5">
                      <Input value={row.label} onChange={e => setB2bForm(f => ({ ...f, pwaPoints: f.pwaPoints.map((x, idx) => idx === i ? { ...x, label: e.target.value } : x) }))} placeholder="Row label" />
                      <Input value={row.native} onChange={e => setB2bForm(f => ({ ...f, pwaPoints: f.pwaPoints.map((x, idx) => idx === i ? { ...x, native: e.target.value } : x) }))} placeholder="App Store / Play Store" />
                      <Input value={row.pwa} onChange={e => setB2bForm(f => ({ ...f, pwaPoints: f.pwaPoints.map((x, idx) => idx === i ? { ...x, pwa: e.target.value } : x) }))} placeholder="Our PWA" />
                    </div>
                    <button onClick={() => setB2bForm(f => ({ ...f, pwaPoints: f.pwaPoints.filter((_, idx) => idx !== i) }))} className="text-danger self-start mt-2">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <Button variant="ghost" size="sm" onClick={() => setB2bForm(f => ({ ...f, pwaPoints: [...f.pwaPoints, { label: '', native: '', pwa: '' }] }))}>
                  <Plus className="w-3.5 h-3.5" /> Add Row
                </Button>
              </div>
            </div>

            <div>
              <label className="text-xs text-text-secondary mb-1 block">Comparison Section Headline</label>
              <Input value={b2bForm.comparisonHeadline} onChange={e => setB2bForm(f => ({ ...f, comparisonHeadline: e.target.value }))} placeholder="What this actually replaces" />
            </div>
            <div>
              <label className="text-xs text-text-secondary mb-2 block">Build-It-Yourself vs Buy-It Comparison</label>
              <div className="space-y-2">
                {b2bForm.comparisonPoints.map((row, i) => (
                  <div key={i} className="flex gap-2">
                    <div className="flex-1 grid grid-cols-3 gap-1.5">
                      <Input value={row.label} onChange={e => setB2bForm(f => ({ ...f, comparisonPoints: f.comparisonPoints.map((x, idx) => idx === i ? { ...x, label: e.target.value } : x) }))} placeholder="Row label" />
                      <Input value={row.diy} onChange={e => setB2bForm(f => ({ ...f, comparisonPoints: f.comparisonPoints.map((x, idx) => idx === i ? { ...x, diy: e.target.value } : x) }))} placeholder="DIY" />
                      <Input value={row.us} onChange={e => setB2bForm(f => ({ ...f, comparisonPoints: f.comparisonPoints.map((x, idx) => idx === i ? { ...x, us: e.target.value } : x) }))} placeholder="Us" />
                    </div>
                    <button onClick={() => setB2bForm(f => ({ ...f, comparisonPoints: f.comparisonPoints.filter((_, idx) => idx !== i) }))} className="text-danger self-start mt-2">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <Button variant="ghost" size="sm" onClick={() => setB2bForm(f => ({ ...f, comparisonPoints: [...f.comparisonPoints, { label: '', diy: '', us: '' }] }))}>
                  <Plus className="w-3.5 h-3.5" /> Add Row
                </Button>
              </div>
            </div>

            <div>
              <label className="text-xs text-text-secondary mb-2 block">Pricing Tiers</label>
              <div className="space-y-3">
                {b2bForm.pricingTiers.map((tier, i) => (
                  <div key={i} className="border border-white/10 rounded-xl p-3 space-y-2">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <Input value={tier.name} onChange={e => setB2bForm(f => ({ ...f, pricingTiers: f.pricingTiers.map((t, idx) => idx === i ? { ...t, name: e.target.value } : t) }))} placeholder="Name" />
                      <Input value={tier.price} onChange={e => setB2bForm(f => ({ ...f, pricingTiers: f.pricingTiers.map((t, idx) => idx === i ? { ...t, price: e.target.value } : t) }))} placeholder="Price (or Custom)" />
                      <Input value={tier.period} onChange={e => setB2bForm(f => ({ ...f, pricingTiers: f.pricingTiers.map((t, idx) => idx === i ? { ...t, period: e.target.value } : t) }))} placeholder="/month" />
                      <label className="flex items-center gap-1.5 text-xs text-text-secondary">
                        <input type="checkbox" checked={!!tier.highlighted} onChange={e => setB2bForm(f => ({ ...f, pricingTiers: f.pricingTiers.map((t, idx) => idx === i ? { ...t, highlighted: e.target.checked } : t) }))} />
                        Highlighted
                      </label>
                    </div>
                    <Input value={tier.description} onChange={e => setB2bForm(f => ({ ...f, pricingTiers: f.pricingTiers.map((t, idx) => idx === i ? { ...t, description: e.target.value } : t) }))} placeholder="Description" />
                    <Input
                      value={tier.features.join(', ')}
                      onChange={e => setB2bForm(f => ({ ...f, pricingTiers: f.pricingTiers.map((t, idx) => idx === i ? { ...t, features: e.target.value.split(',').map(s => s.trim()).filter(Boolean) } : t) }))}
                      placeholder="Features, comma-separated"
                    />
                    <button onClick={() => setB2bForm(f => ({ ...f, pricingTiers: f.pricingTiers.filter((_, idx) => idx !== i) }))} className="text-xs text-danger">Remove Tier</button>
                  </div>
                ))}
                <Button variant="ghost" size="sm" onClick={() => setB2bForm(f => ({ ...f, pricingTiers: [...f.pricingTiers, { name: '', price: '', period: '/month', description: '', features: [] }] }))}>
                  <Plus className="w-3.5 h-3.5" /> Add Tier
                </Button>
              </div>
            </div>

            <div>
              <label className="text-xs text-text-secondary mb-1 block">Guarantee Text (shown under the price)</label>
              <Input value={b2bForm.guaranteeText ?? ''} onChange={e => setB2bForm(f => ({ ...f, guaranteeText: e.target.value }))} />
            </div>

            <div>
              <label className="text-xs text-text-secondary mb-2 block">FAQ</label>
              <div className="space-y-2">
                {b2bForm.faqs.map((item, i) => (
                  <div key={i} className="flex gap-2">
                    <div className="flex-1 space-y-1.5">
                      <Input value={item.q} onChange={e => setB2bForm(f => ({ ...f, faqs: f.faqs.map((x, idx) => idx === i ? { ...x, q: e.target.value } : x) }))} placeholder="Question" />
                      <textarea
                        className="w-full bg-surface-elevated border border-border rounded-xl px-3.5 py-2.5 text-sm text-white resize-none"
                        rows={2}
                        value={item.a}
                        onChange={e => setB2bForm(f => ({ ...f, faqs: f.faqs.map((x, idx) => idx === i ? { ...x, a: e.target.value } : x) }))}
                        placeholder="Answer"
                      />
                    </div>
                    <button onClick={() => setB2bForm(f => ({ ...f, faqs: f.faqs.filter((_, idx) => idx !== i) }))} className="text-danger self-start mt-2">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <Button variant="ghost" size="sm" onClick={() => setB2bForm(f => ({ ...f, faqs: [...f.faqs, { q: '', a: '' }] }))}>
                  <Plus className="w-3.5 h-3.5" /> Add FAQ
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-text-secondary mb-1 block">Final CTA Headline</label>
                <Input value={b2bForm.finalCtaHeadline} onChange={e => setB2bForm(f => ({ ...f, finalCtaHeadline: e.target.value }))} />
              </div>
              <div>
                <label className="text-xs text-text-secondary mb-1 block">Final CTA Subtext</label>
                <Input value={b2bForm.finalCtaSubtext} onChange={e => setB2bForm(f => ({ ...f, finalCtaSubtext: e.target.value }))} />
              </div>
            </div>

            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setB2bForm(DEFAULT_B2B_LANDING_CONFIG)}>Reset to Default</Button>
              <Button onClick={handleSaveB2b} loading={savingB2b} fullWidth>Save B2B Landing Page</Button>
            </div>
          </Card>

          {/* Legal Pages */}
          <Card className="p-4 lg:p-5 space-y-4">
            <h2 className="text-base font-bold text-white">Legal Pages</h2>
            <p className="text-xs text-text-secondary">
              Edit your Privacy Policy, Terms & Conditions, and B2B Terms (the separate agreement for the white-label trainer offer). Use blank lines between paragraphs and start a line with <code className="bg-black/30 px-1 rounded">## </code> for a section heading.
            </p>
            {/* The textareas open pre-filled with the built-in text, so one tap
                of Save stores a copy that then shadows every later improvement
                to the built-in version. These load the current built-in text
                back in; Save afterwards stores that. */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs text-text-secondary block">Privacy Policy</label>
                <button type="button" onClick={() => setLegalForm(s => ({ ...s, privacyPolicyText: DEFAULT_PRIVACY_POLICY }))} className="text-[11px] font-semibold text-accent hover:underline">Load the built-in text</button>
              </div>
              <textarea
                value={legalForm.privacyPolicyText}
                onChange={e => setLegalForm(s => ({ ...s, privacyPolicyText: e.target.value }))}
                rows={8}
                className="w-full bg-surface border border-white/10 rounded-xl px-3 py-2.5 text-white text-xs font-mono placeholder:text-text-tertiary focus:outline-none focus:border-accent/50 resize-y"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs text-text-secondary block">Terms & Conditions</label>
                <button type="button" onClick={() => setLegalForm(s => ({ ...s, termsText: DEFAULT_TERMS }))} className="text-[11px] font-semibold text-accent hover:underline">Load the built-in text</button>
              </div>
              <textarea
                value={legalForm.termsText}
                onChange={e => setLegalForm(s => ({ ...s, termsText: e.target.value }))}
                rows={8}
                className="w-full bg-surface border border-white/10 rounded-xl px-3 py-2.5 text-white text-xs font-mono placeholder:text-text-tertiary focus:outline-none focus:border-accent/50 resize-y"
              />
            </div>
            <div>
              <label className="text-xs text-text-secondary mb-1 block">B2B Terms & Conditions (shown at /b2b-terms, linked from the /trainers page)</label>
              <textarea
                value={legalForm.b2bTermsText}
                onChange={e => setLegalForm(s => ({ ...s, b2bTermsText: e.target.value }))}
                rows={8}
                className="w-full bg-surface border border-white/10 rounded-xl px-3 py-2.5 text-white text-xs font-mono placeholder:text-text-tertiary focus:outline-none focus:border-accent/50 resize-y"
              />
            </div>
            <Button onClick={handleSaveLegal} loading={savingLegal} fullWidth>Save Legal Pages</Button>
          </Card>

          {/* Stripe Configuration */}
          <Card className="p-4 lg:p-5 space-y-4">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-green-400" /> Stripe Payment Processor
            </h2>
            <p className="text-xs text-text-secondary">Configure Stripe to accept membership payments from your clients.</p>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-text-secondary mb-1 block">Stripe Publishable Key <span className="text-text-tertiary">(pk_live_… or pk_test_…)</span></label>
                <Input
                  value={settingsForm.stripePublishableKey}
                  onChange={e => setSettingsForm(s => ({ ...s, stripePublishableKey: e.target.value }))}
                  placeholder="pk_live_…"
                />
                <p className="text-xs text-text-tertiary mt-1">Safe to store — this is the public key only.</p>
              </div>
              <div className="p-3 bg-surface-elevated rounded-xl border border-yellow-400/20">
                <div className="flex items-center gap-2 mb-1">
                  <Key className="w-4 h-4 text-yellow-400" />
                  <p className="text-sm font-medium text-white">STRIPE_SECRET_KEY</p>
                  <Badge variant="muted">Env var only</Badge>
                </div>
                <p className="text-xs text-text-tertiary">The Stripe secret key is managed in the <button className="text-accent underline" onClick={() => setTab('integrations')}>Integrations</button> tab, not here.</p>
              </div>
            </div>
            <Button onClick={handleSaveSettings} loading={savingSettings} fullWidth>Save Stripe Config</Button>
            <a href="https://dashboard.stripe.com/apikeys" target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-sm text-accent hover:underline">
              <ExternalLink className="w-3.5 h-3.5" /> Stripe API Keys Dashboard
            </a>
          </Card>

          <Card className="p-5 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Key className="w-4 h-4 text-yellow-400" /> API Keys & Storage
              </h2>
              <p className="text-xs text-text-secondary mt-1">OpenAI, Stripe, R2, and push notification keys are managed in one place now.</p>
            </div>
            <Button size="sm" onClick={() => setTab('integrations')}>Open Integrations</Button>
          </Card>
        </div>
      )}

      {/* ── Client Profile & Health Info Modal ───────────────────────────────── */}
      <Modal
        open={!!profileDetailUser}
        onClose={() => setProfileDetailUser(null)}
        title={profileDetailUser?.displayName || profileDetailUser?.email || 'Client Profile'}
      >
        {profileDetailUser && (
          <div className="space-y-4">
            <Card className="p-4 space-y-2">
              <h3 className="text-xs font-bold text-text-tertiary uppercase tracking-wide">Onboarding</h3>
              <div className="grid grid-cols-2 gap-y-1.5 text-xs">
                <span className="text-text-tertiary">Training for</span><span className="text-white">{intakeAnswerLabel('trainingFor', profileDetailUser.trainingFor) ?? '—'}</span>
                <span className="text-text-tertiary">Goal</span><span className="text-white">{profileDetailUser.fitnessGoal || '—'}</span>
                <span className="text-text-tertiary">Occupation</span><span className="text-white">{intakeAnswerLabel('occupation', profileDetailUser.occupation) ?? '—'}</span>
                <span className="text-text-tertiary">Experience</span><span className="text-white">{profileDetailUser.experience || '—'}</span>
                <span className="text-text-tertiary">Training Days</span><span className="text-white">{profileDetailUser.trainingDays ?? '—'}</span>
                <span className="text-text-tertiary">Equipment</span><span className="text-white">{profileDetailUser.equipment || '—'}</span>
                <span className="text-text-tertiary">Biggest blocker</span><span className="text-white">{intakeAnswerLabel('blocker', profileDetailUser.blocker) ?? '—'}</span>
                <span className="text-text-tertiary">Priority</span><span className="text-white">{intakeAnswerLabel('priority', profileDetailUser.priority) ?? '—'}</span>
                <span className="text-text-tertiary">Sex</span><span className="text-white">{profileDetailUser.sex || '—'}</span>
                <span className="text-text-tertiary">Age</span><span className="text-white">{profileDetailUser.age ?? '—'}</span>
                <span className="text-text-tertiary">Height</span><span className="text-white">{profileDetailUser.heightCm ? `${profileDetailUser.heightCm} cm` : '—'}</span>
                <span className="text-text-tertiary">Weight</span><span className="text-white">{profileDetailUser.currentWeightKg ? `${profileDetailUser.currentWeightKg} kg` : '—'}</span>
              </div>
              {profileDetailUser.limitations && (
                <div className="pt-1.5 border-t border-white/5">
                  <p className="text-text-tertiary text-xs mb-0.5">Limitations</p>
                  <p className="text-white text-xs">{profileDetailUser.limitations}</p>
                </div>
              )}
            </Card>

            <Card className="p-4 space-y-3">
              <h3 className="text-xs font-bold text-text-tertiary uppercase tracking-wide">Training Activity</h3>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2.5 bg-surface-elevated rounded-xl">
                  <p className="text-sm font-bold text-white">{profileDetailUser.powerLevel ?? 0}</p>
                  <p className="text-[10px] text-text-tertiary">Power Level</p>
                </div>
                <div className="p-2.5 bg-surface-elevated rounded-xl">
                  <p className="text-sm font-bold text-white">{profileDetailUser.statsCache?.streak ?? 0}d</p>
                  <p className="text-[10px] text-text-tertiary">Streak</p>
                </div>
                <div className="p-2.5 bg-surface-elevated rounded-xl">
                  <p className="text-sm font-bold text-white">{profileDetailUser.statsCache?.totalWorkouts ?? profileDetailUser.stats?.totalWorkouts ?? 0}</p>
                  <p className="text-[10px] text-text-tertiary">Total Workouts</p>
                </div>
              </div>
              {profileDetailWorkouts.length === 0 ? (
                <p className="text-xs text-text-tertiary">No workouts logged yet.</p>
              ) : (
                <div className="space-y-1.5">
                  <p className="text-[10px] text-text-tertiary uppercase tracking-wide">Recent Sessions</p>
                  {profileDetailWorkouts.map((w) => {
                    const ts = w.completedAt as { toDate?: () => Date } | null;
                    const d = ts?.toDate?.();
                    return (
                      <div key={w.id} className="flex items-center justify-between text-xs px-3 py-2 bg-surface-elevated rounded-lg">
                        <span className="text-white">{w.duration ? `${w.duration} min` : 'Session'} · {Array.isArray(w.exercises) ? w.exercises.length : 0} exercises</span>
                        <span className="text-text-tertiary">{d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            {profileDetailUser.medicalHistory ? (
              <Card className="p-4 space-y-2">
                <h3 className="text-xs font-bold text-text-tertiary uppercase tracking-wide">Health Screening</h3>
                {(() => {
                  const m = profileDetailUser.medicalHistory;
                  const rows: { label: string; value?: boolean; detail?: string }[] = [
                    { label: 'Practices sports/exercise', value: m.practicesSports, detail: m.sportsDetail },
                    { label: 'Movement/coordination disorders', value: m.movementDisorders, detail: m.movementDisordersDetail },
                    { label: 'Previous surgeries', value: m.previousSurgeries, detail: m.previousSurgeriesDetail },
                    { label: 'Sports injuries', value: m.sportsInjuries, detail: m.sportsInjuriesDetail },
                    { label: 'Musculoskeletal problems', value: m.musculoskeletalProblems, detail: m.musculoskeletalProblemsDetail },
                    { label: 'Heart disease', value: m.heartDisease, detail: m.heartDiseaseDetail },
                    { label: 'Other medical conditions', value: m.otherMedicalConditions, detail: m.otherMedicalConditionsDetail },
                    { label: 'Smokes', value: m.smokes },
                    { label: 'Drinks alcohol regularly', value: m.drinksAlcoholRegularly, detail: m.alcoholFrequency },
                    { label: 'Suffers from stress', value: m.suffersFromStress },
                    { label: 'Sleeping pills/sedatives', value: m.takesSleepingPills },
                    { label: 'Pain medication', value: m.takesPainMedication },
                    { label: 'Beta blockers', value: m.takesBetaBlockers },
                    { label: 'Eats fatty/sweet foods often', value: m.eatsFattyOrSweetFoodsOften },
                    { label: 'Experiences food cravings', value: m.experiencesFoodCravings },
                  ].filter((r) => r.value !== undefined);
                  return (
                    <>
                      {(m.bodyFatPercent || m.bloodPressure || m.restingHeartRate || m.dailyFluidIntake) && (
                        <div className="grid grid-cols-2 gap-y-1.5 text-xs pb-2 border-b border-white/5">
                          {m.bodyFatPercent && (<><span className="text-text-tertiary">Body Fat</span><span className="text-white">{m.bodyFatPercent}%</span></>)}
                          {m.bloodPressure && (<><span className="text-text-tertiary">Blood Pressure</span><span className="text-white">{m.bloodPressure}</span></>)}
                          {m.restingHeartRate && (<><span className="text-text-tertiary">Resting HR</span><span className="text-white">{m.restingHeartRate} bpm</span></>)}
                          {m.dailyFluidIntake && (<><span className="text-text-tertiary">Fluid Intake</span><span className="text-white">{m.dailyFluidIntake}</span></>)}
                        </div>
                      )}
                      {rows.length === 0 ? (
                        <p className="text-xs text-text-tertiary">No screening answers recorded.</p>
                      ) : (
                        <div className="space-y-1.5">
                          {rows.map((r) => (
                            <div key={r.label} className="flex items-start justify-between gap-2 text-xs">
                              <span className="text-text-secondary">{r.label}</span>
                              <span className={`font-medium flex-shrink-0 ${r.value ? 'text-yellow-400' : 'text-text-tertiary'}`}>
                                {r.value ? (r.detail ? r.detail : 'Yes') : 'No'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  );
                })()}
              </Card>
            ) : (
              <Card className="p-4">
                <p className="text-xs text-text-tertiary">No health screening submitted (onboarding predates this feature, or was skipped).</p>
              </Card>
            )}

            <Card className="p-4 space-y-2">
              <h3 className="text-xs font-bold text-text-tertiary uppercase tracking-wide">Body Progress Photos</h3>
              {profileDetailPhotos.length === 0 ? (
                <p className="text-xs text-text-tertiary">No progress photos uploaded yet.</p>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {profileDetailPhotos.map((p) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={p.id} src={adminPhotoSrc(p.photoUrl)} alt="Progress" className="w-full aspect-square object-cover rounded-lg" />
                  ))}
                </div>
              )}
            </Card>
          </div>
        )}
      </Modal>

      {/* ── AI Nutrition Plan Modal ──────────────────────────────────────────── */}
      <Modal
        open={!!nutritionModalUser}
        onClose={() => { setNutritionModalUser(null); setNutritionDraft(null); }}
        title={`Nutrition Plan — ${nutritionModalUser?.displayName || nutritionModalUser?.email || ''}`}
      >
        <div className="space-y-4">
          {!nutritionDraft ? (
            <>
              <p className="text-sm text-text-secondary">
                AI will generate a plan based on this client&apos;s onboarding profile (goal, experience, sex, age, height, weight, limitations).
              </p>
              <div>
                <label className="text-xs text-text-secondary mb-1 block">Additional instructions (optional)</label>
                <textarea
                  value={nutritionTrainerNotes}
                  onChange={(e) => setNutritionTrainerNotes(e.target.value)}
                  placeholder="e.g. vegetarian, 5 meals/day, avoid dairy…"
                  rows={3}
                  className="w-full bg-surface border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm placeholder:text-text-tertiary focus:outline-none focus:border-accent/50 resize-none"
                />
              </div>
              <Button fullWidth onClick={handleGenerateNutrition} loading={generatingNutrition}>
                <Wand2 className="w-4 h-4" /> Generate with AI
              </Button>
            </>
          ) : (
            <>
              <div className="grid grid-cols-4 gap-2">
                {(['calories', 'protein', 'carbs', 'fat'] as const).map((key) => (
                  <div key={key}>
                    <label className="text-[10px] text-text-tertiary uppercase block mb-1">{key}</label>
                    <input
                      type="number"
                      value={nutritionDraft[key]}
                      onChange={(e) => setNutritionDraft(prev => prev ? { ...prev, [key]: Number(e.target.value) } : prev)}
                      className="w-full bg-surface border border-white/10 rounded-lg px-2 py-1.5 text-white text-sm"
                    />
                  </div>
                ))}
              </div>

              <div className="space-y-3 max-h-80 overflow-y-auto">
                {nutritionDraft.meals.map((meal, i) => (
                  <div key={i} className="p-3 bg-surface-elevated rounded-xl border border-white/5">
                    <input
                      value={meal.name}
                      onChange={(e) => setNutritionDraft(prev => {
                        if (!prev) return prev;
                        const meals = [...prev.meals];
                        meals[i] = { ...meals[i], name: e.target.value };
                        return { ...prev, meals };
                      })}
                      className="w-full bg-transparent text-sm font-bold text-white mb-2 focus:outline-none"
                    />
                    <textarea
                      value={meal.items.join('\n')}
                      onChange={(e) => setNutritionDraft(prev => {
                        if (!prev) return prev;
                        const meals = [...prev.meals];
                        meals[i] = { ...meals[i], items: e.target.value.split('\n').filter(Boolean) };
                        return { ...prev, meals };
                      })}
                      rows={3}
                      className="w-full bg-surface border border-white/10 rounded-lg px-2 py-1.5 text-xs text-text-secondary focus:outline-none focus:border-accent/50 resize-none"
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="text-xs text-text-secondary mb-1 block">Coach notes</label>
                <textarea
                  value={nutritionDraft.coachNotes ?? ''}
                  onChange={(e) => setNutritionDraft(prev => prev ? { ...prev, coachNotes: e.target.value } : prev)}
                  rows={2}
                  className="w-full bg-surface border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm resize-none focus:outline-none focus:border-accent/50"
                />
              </div>

              <div className="flex gap-2">
                <Button variant="ghost" onClick={handleGenerateNutrition} loading={generatingNutrition}>
                  <RefreshCw className="w-3.5 h-3.5" /> Regenerate
                </Button>
                <Button fullWidth onClick={handleAssignNutrition} loading={assigningNutrition}>
                  Assign to Client
                </Button>
              </div>
            </>
          )}
        </div>
      </Modal>

      {/* ── Client Goal Modal ────────────────────────────────────────────────── */}
      <Modal
        open={!!goalModalUser}
        onClose={() => setGoalModalUser(null)}
        title={`Goals — ${goalModalUser?.displayName || goalModalUser?.email || ''}`}
      >
        <div className="space-y-4">
          <div className="bg-surface-elevated rounded-2xl p-4 space-y-3 border border-accent/30">
            <p className="text-sm font-bold text-white">New Goal</p>
            <div>
              <label className="text-xs text-text-secondary mb-1 block">Title</label>
              <input
                value={goalForm.title}
                onChange={e => setGoalForm(f => ({ ...f, title: e.target.value }))}
                placeholder="e.g. Bench press 100kg"
                className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50"
              />
            </div>
            <div>
              <label className="text-xs text-text-secondary mb-1 block">Notes (optional)</label>
              <textarea
                value={goalForm.description}
                onChange={e => setGoalForm(f => ({ ...f, description: e.target.value }))}
                placeholder="Any context or instructions for the client…"
                rows={2}
                className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50 resize-none"
              />
            </div>
            <div>
              <label className="text-xs text-text-secondary mb-1 block">Category</label>
              <select
                value={goalForm.category}
                onChange={e => setGoalForm(f => ({ ...f, category: e.target.value as GoalCategory }))}
                className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-accent/50"
              >
                <option value="strength">Strength</option>
                <option value="weight">Weight</option>
                <option value="workouts">Workouts</option>
                <option value="nutrition">Nutrition</option>
                <option value="custom">Custom</option>
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-xs text-text-secondary mb-1 block">Target</label>
                <input
                  type="number" step="any"
                  value={goalForm.targetValue}
                  onChange={e => setGoalForm(f => ({ ...f, targetValue: e.target.value }))}
                  placeholder="100"
                  className="w-full bg-surface border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50"
                />
              </div>
              <div>
                <label className="text-xs text-text-secondary mb-1 block">Starting</label>
                <input
                  type="number" step="any"
                  value={goalForm.currentValue}
                  onChange={e => setGoalForm(f => ({ ...f, currentValue: e.target.value }))}
                  placeholder="80"
                  className="w-full bg-surface border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50"
                />
              </div>
              <div>
                <label className="text-xs text-text-secondary mb-1 block">Unit</label>
                <input
                  value={goalForm.unit}
                  onChange={e => setGoalForm(f => ({ ...f, unit: e.target.value }))}
                  placeholder="kg"
                  className="w-full bg-surface border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50"
                />
              </div>
            </div>
            <div>
              <label className="text-xs text-text-secondary mb-1 block">Target Date (optional)</label>
              <input
                type="date"
                value={goalForm.targetDate}
                onChange={e => setGoalForm(f => ({ ...f, targetDate: e.target.value }))}
                className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-accent/50"
              />
            </div>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={goalForm.alsoMessage}
                onChange={e => setGoalForm(f => ({ ...f, alsoMessage: e.target.checked }))}
                className="w-4 h-4 accent-accent"
              />
              <span className="text-sm text-white">Also send as a coach message</span>
            </label>
            <Button fullWidth loading={savingGoal} disabled={!goalForm.title.trim()} onClick={handleCreateGoal}>
              <Target className="w-4 h-4" /> Set Goal &amp; Notify Client
            </Button>
          </div>

          <div>
            <p className="text-xs font-medium text-text-secondary mb-2">Existing Goals</p>
            {loadingGoals ? (
              <Skeleton className="h-16 rounded-xl" />
            ) : clientGoals.length === 0 ? (
              <p className="text-text-tertiary text-sm text-center py-3">No goals set yet.</p>
            ) : (
              <div className="space-y-2">
                {clientGoals.map((goal) => (
                  <div key={goal.id} className="p-3 bg-surface-elevated rounded-xl">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-bold text-white">{goal.title}</p>
                          <Badge variant={goal.status === 'completed' ? 'success' : goal.status === 'missed' ? 'danger' : 'muted'}>
                            {goal.status}
                          </Badge>
                        </div>
                        {goal.targetValue !== undefined && (
                          <p className="text-xs text-text-secondary mt-0.5">
                            {goal.currentValue ?? 0}{goal.unit ?? ''} → {goal.targetValue}{goal.unit ?? ''}
                          </p>
                        )}
                        {goal.targetDate && <p className="text-[10px] text-text-tertiary mt-0.5">Due {new Date(goal.targetDate).toLocaleDateString()}</p>}
                      </div>
                      <div className="flex gap-1 flex-shrink-0">
                        {goal.status === 'active' && (
                          <button onClick={() => handleGoalStatusChange(goal, 'completed')} title="Mark complete" className="p-1.5 rounded-lg hover:bg-success/10 text-text-secondary hover:text-success transition-colors">
                            <CheckCircle className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button onClick={() => handleDeleteGoal(goal)} className="p-2.5 rounded-lg hover:bg-danger/10 text-text-secondary hover:text-danger transition-colors">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Modal>

    </div>
    </AdminShell>
  );
}
