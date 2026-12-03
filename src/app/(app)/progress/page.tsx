'use client';
export const dynamic = 'force-dynamic';

import { saveWeightToHealth } from '@/lib/native/health';
import { AnalyticsLab } from '@/components/progress/AnalyticsLab';
import { TrainingCalendar } from '@/components/progress/TrainingCalendar';
import { useState, useEffect, useRef } from 'react';
import nextDynamic from 'next/dynamic';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { TrendingUp, Award, Flame, Activity, Trophy, Image as ImageIcon, Dumbbell, Scale, Zap, Plus, Target, Camera, Lock, Trash2, GitCompare, ChevronRight } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { getUserWorkouts, getWeightHistory, getSystemConfig, subscribeProgressPhotos, createProgressPhoto, deleteProgressPhoto, getWeeklySummary, type WeeklySummary } from '@/lib/firestore';
import { recordWeight } from '@/lib/actions';
import { MeasurementsCard } from '@/components/progress/MeasurementsCard';
import { lbsToKg, kgToLbs, formatBodyWeight } from '@/lib/utils';
import { uploadUserContent, resolveStorageProvider } from '@/lib/uploadVideo';
import { getLevelTier, xpToNextLevel } from '@/lib/xp';
import { ACHIEVEMENT_DEFS } from '@/lib/achievements';
import type { ProgressPhoto } from '@/types';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { Button } from '@/components/ui/Button';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Modal } from '@/components/ui/Modal';
import { BeforeAfterSlider } from '@/components/progress/BeforeAfterSlider';
import toast from 'react-hot-toast';

// recharts is a large dependency — load it only when this page actually
// renders a chart, instead of bundling it into every visit to /progress
// (it was the single heaviest chunk in the app, ~104kB, entirely from this
// one bar chart).
const WeeklyActivityChart = nextDynamic(() => import('@/components/progress/WeeklyActivityChart'), {
  ssr: false,
  loading: () => <div className="h-[120px]" />,
});
const WeightHistoryChart = nextDynamic(() => import('@/components/progress/WeightHistoryChart'), {
  ssr: false,
  loading: () => <div className="h-[140px]" />,
});

interface WorkoutEntry {
  id: string;
  completedAt: unknown;
  duration?: number;
  exercises?: unknown[];
}

export default function ProgressPage() {
  const { user, profile, refreshProfile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<'level' | 'workouts' | 'streak' | 'weight' | null>(null);
  const [tab, setTab] = useState<'analytics' | 'milestones' | 'photos'>('analytics');
  const [workouts, setWorkouts] = useState<WorkoutEntry[]>([]);
  const [weightHistory, setWeightHistory] = useState<{ date: string; weightKg: number }[]>([]);
  const [weightModal, setWeightModal] = useState(false);
  const [weightInput, setWeightInput] = useState('');
  const [savingWeight, setSavingWeight] = useState(false);
  const [photos, setPhotos] = useState<ProgressPhoto[]>([]);
  const [weeklySummary, setWeeklySummary] = useState<WeeklySummary | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoViewer, setPhotoViewer] = useState<ProgressPhoto | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const powerLevel = profile?.powerLevel ?? 0;
  const totalXP = profile?.xp ?? 0;
  const tier = getLevelTier(powerLevel);
  const { current: xpInLevel, needed: xpPerLevel } = xpToNextLevel(totalXP);
  const earnedAchievements = new Set(profile?.achievements ?? []);
  const totalWorkouts = profile?.statsCache?.totalWorkouts ?? profile?.stats?.totalWorkouts ?? workouts.length;
  const streak = profile?.statsCache?.streak ?? profile?.stats?.streak ?? 0;

  useEffect(() => {
    if (!user) return;
    getUserWorkouts(user.uid, 80)
      .then((w) => setWorkouts(w as WorkoutEntry[]))
      .finally(() => setLoading(false));
    getWeightHistory(user.uid, 30).then(setWeightHistory).catch(() => {});
    getWeeklySummary(user.uid).then(setWeeklySummary).catch(() => {});
    const unsub = subscribeProgressPhotos(user.uid, setPhotos);
    return unsub;
  }, [user]);

  // Picking a photo first asks for today's weight (pre-filled with the last
  // one), so the photo carries a real number for the before/after compare
  // instead of whatever the profile happened to hold.
  const [pendingPhoto, setPendingPhoto] = useState<File | null>(null);
  const [photoWeight, setPhotoWeight] = useState('');

  const handlePhotoSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please choose an image file');
      return;
    }
    const cur = profile?.currentWeightKg;
    setPhotoWeight(cur ? String(+(weightUnit === 'lbs' ? kgToLbs(cur) : cur).toFixed(1)) : '');
    setPendingPhoto(file);
  };

  const savePendingPhoto = async () => {
    const file = pendingPhoto;
    if (!file || !user) return;
    const entered = parseFloat(photoWeight);
    const kg = Number.isFinite(entered) ? (weightUnit === 'lbs' ? lbsToKg(entered) : entered) : null;
    if (photoWeight.trim() && (kg === null || kg < 20 || kg > 400)) {
      toast.error('Enter a valid weight');
      return;
    }
    setUploadingPhoto(true);
    try {
      const cfg = await getSystemConfig().catch(() => null);
      const provider = resolveStorageProvider(cfg?.storageProvider);
      const photoUrl = await uploadUserContent(provider, user, file, 'progressPhotos');
      await createProgressPhoto({
        userId: user.uid,
        photoUrl,
        ...(kg ? { weightKg: +kg.toFixed(2) } : {}),
      });
      // A new number also goes in the weight log, like Log Weight.
      if (kg && Math.abs(kg - (profile?.currentWeightKg ?? 0)) >= 0.05) {
        await recordWeight(user.uid, kg).catch(() => {});
        saveWeightToHealth(kg).catch(() => {});
        getWeightHistory(user.uid, 30).then(setWeightHistory).catch(() => {});
        refreshProfile().catch(() => {});
      }
      setPendingPhoto(null);
      toast.success('Progress photo saved');
    } catch {
      toast.error('Failed to upload photo');
    } finally {
      setUploadingPhoto(false);
    }
  };

  function photoDate(p: ProgressPhoto): Date | null {
    const ts = p.createdAt as { toDate?: () => Date } | null;
    return ts?.toDate?.() ?? null;
  }

  function togglePhotoSelect(id: string) {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  }

  const comparePhotos = compareIds
    .map((id) => photos.find((p) => p.id === id))
    .filter((p): p is ProgressPhoto => !!p)
    .sort((a, b) => (photoDate(a)?.getTime() ?? 0) - (photoDate(b)?.getTime() ?? 0));

  const handleDeletePhoto = async (photo: ProgressPhoto) => {
    try {
      await deleteProgressPhoto(photo.id);
      setPhotoViewer(null);
      toast.success('Photo deleted');
    } catch {
      toast.error('Failed to delete photo');
    }
  };

  // Build weekly volume chart from real workouts
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const volumeByDay: Record<string, number> = { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0, Sun: 0 };
  // Filtered by DATE, not `.slice(0, 7)`. Taking the 7 most recent sessions
  // regardless of when they happened plotted them all under a "this week"
  // framing: someone who trained 7 times across the last 5 weeks saw every
  // one of them as if it were this week (with same-weekday sessions from
  // different weeks summed into a single bar), while someone who trained 10
  // times this week only ever saw 7 of them.
  const startOfWeek = new Date();
  startOfWeek.setHours(0, 0, 0, 0);
  // Week starts Monday, matching the Mon-Sun axis rendered below.
  startOfWeek.setDate(startOfWeek.getDate() - ((startOfWeek.getDay() + 6) % 7));
  workouts.forEach((w) => {
    const ts = w.completedAt as { toDate?: () => Date } | null;
    const date = ts?.toDate?.();
    if (date && date >= startOfWeek) {
      const key = DOW[date.getDay()];
      volumeByDay[key] = (volumeByDay[key] ?? 0) + (w.duration ?? 30);
    }
  });
  const volumeData = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => ({
    date: d,
    minutes: volumeByDay[d] ?? 0,
  }));

  const weightUnit = (profile?.weightUnit as 'kg' | 'lbs') ?? 'kg';

  // Details behind the stat tiles, from the same loaded workouts.
  const dayMs = 86_400_000;
  const stamps = workouts.map((w) => (w.completedAt as { toDate?: () => Date } | null)?.toDate?.()?.getTime()).filter((t): t is number => typeof t === 'number');
  const weekBars = Array.from({ length: 8 }, (_, i) => {
    const from = startOfWeek.getTime() - (7 - i) * 7 * dayMs, to = from + 7 * dayMs;
    return { date: new Date(from).toLocaleDateString(undefined, { day: 'numeric', month: 'numeric' }), minutes: stamps.filter((t) => t >= from && t < to).length };
  });
  const last14 = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (13 - i));
    return { d, on: stamps.some((t) => t >= d.getTime() && t < d.getTime() + dayMs) };
  });
  const firstW = weightHistory[0]?.weightKg, lastW = weightHistory[weightHistory.length - 1]?.weightKg;
  const wDelta = firstW && lastW ? (weightUnit === 'lbs' ? kgToLbs(lastW) - kgToLbs(firstW) : lastW - firstW) : null;

  const handleLogWeight = async () => {
    if (!user || !weightInput) return;
    const entered = parseFloat(weightInput);
    // recordWeight always expects kg — the input/label below is in the
    // user's own unit, so an lbs user typing "180" must be converted
    // before saving, or it's stored as 180kg (~397 lbs) and corrupts
    // every weight-based chart/calculation downstream.
    const kg = weightUnit === 'lbs' ? lbsToKg(entered) : entered;
    if (isNaN(entered) || kg < 20 || kg > 400) {
      toast.error('Enter a valid weight');
      return;
    }
    setSavingWeight(true);
    try {
      await recordWeight(user.uid, kg);
      saveWeightToHealth(kg).catch(() => {});
      await refreshProfile();
      setWeightModal(false);
      setWeightInput('');
      toast.success('Weight logged!');
    } catch {
      toast.error('Failed to save weight');
    } finally {
      setSavingWeight(false);
    }
  };

  return (
    <div>
      <Header title="Progress" showBack />
      <div className="px-4 py-4 space-y-5">

        {/* Analytics, Milestones, Photos */}
        <div className="grid grid-cols-3 gap-1.5" role="tablist" aria-label="Progress sections">
          {([['analytics', Activity], ['milestones', Trophy], ['photos', ImageIcon]] as const).map(([k, Icon]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={`py-2.5 rounded-full text-sm font-bold capitalize transition-all border flex items-center justify-center gap-1.5 ${tab === k ? 'text-accent border-accent' : 'text-text-secondary border-transparent'}`}
              style={tab === k ? { background: 'rgb(var(--accent-rgb) / 0.12)', boxShadow: '0 0 16px rgb(var(--accent-rgb) / 0.4), inset 0 0 12px rgb(var(--accent-rgb) / 0.12)' } : { background: 'var(--hc-tile-bg)', borderColor: 'var(--hc-tile-border)' }}>
              <Icon className="w-4 h-4 flex-shrink-0" strokeWidth={1.9} />{k}
            </button>
          ))}
        </div>
        {tab === 'analytics' && <AnalyticsLab />}
        {tab === 'analytics' && (<>
        {/* Fitness level */}
        <div className="wf-rise">
          <button type="button" onClick={() => setDetail('level')} aria-label="Fitness level details" className="block w-full text-left rounded-[20px] p-5 wf-holoart active:scale-[0.99] transition-transform" style={{ border: '1px solid transparent', background: 'var(--hc-card-bg)', boxShadow: 'var(--hc-card-shadow)', '--art': "url('/home/cards/level.webp')", '--art-mask': "url('/progress/art-level.webp')" } as React.CSSProperties}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-text-secondary">Fitness level</p>
                <p className="text-6xl font-black italic text-white leading-none mt-2 tabular-nums">{powerLevel}</p>
                <p className="text-sm font-bold text-accent mt-2 uppercase tracking-wider">{tier.title}</p>
              </div>
            </div>
            <div className="mt-5">
              <div className="flex justify-between text-xs font-semibold text-white mb-1.5 tabular-nums">
                <span>{xpInLevel} / {xpPerLevel} XP</span>
                <span>{Math.round((xpInLevel / Math.max(1, xpPerLevel)) * 100)}%</span>
              </div>
              <ProgressBar value={xpInLevel} max={xpPerLevel} color="accent" size="sm" />
            </div>
            <p className="text-xs text-text-tertiary mt-2 tabular-nums">{Math.max(0, xpPerLevel - xpInLevel)} XP to next level · {totalXP.toLocaleString()} total</p>
          </button>
        </div>

        {/* Key stats */}
        <div className="wf-rise" style={{ animationDelay: `${0.05}s` }}>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-text-secondary mb-2.5">Key stats</p>
          <div className="grid grid-cols-2 gap-3">
            {[
              { icon: Dumbbell, label: 'Total workouts', value: loading ? '…' : String(totalWorkouts), art: '/home/cards/prwall.webp', mask: 'prwall', open: () => setDetail('workouts') },
              { icon: Flame, label: 'Day streak', value: `${streak} day${streak === 1 ? '' : 's'}`, art: '/home/flame.webp', mask: 'flame', open: () => setDetail('streak') },
              { icon: Scale, label: 'Current weight', value: formatBodyWeight(profile?.currentWeightKg, weightUnit), art: '/home/cards/pttest.webp', mask: 'pttest', open: () => setDetail('weight') },
              { icon: Award, label: 'Achievements', value: `${earnedAchievements.size}/${ACHIEVEMENT_DEFS.length}`, art: '/home/cards/level.webp', mask: 'level', open: () => { setTab('milestones'); window.scrollTo({ top: 0 }); } },
            ].map(({ icon: Icon, label, value, art, mask, open }) => (
              <button type="button" onClick={open} key={label} aria-label={`${label}: ${value}. Tap for details.`} className="text-left rounded-[20px] p-4 wf-holoart active:scale-[0.98] transition-transform" style={{ border: '1px solid transparent', background: 'var(--hc-card-bg)', boxShadow: 'var(--hc-card-shadow)', '--art': `url('${art}')`, '--art-mask': `url('/progress/art-${mask}.webp')` } as React.CSSProperties}>
                <span className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: 'rgb(var(--accent-rgb) / 0.12)', border: '1px solid rgb(var(--accent-rgb) / 0.35)' }}>
                  <Icon className="w-[18px] h-[18px] text-accent" strokeWidth={1.8} />
                </span>
                <p className="text-3xl font-black italic text-white leading-none mt-3 tabular-nums">{value}</p>
                <p className="text-xs text-text-secondary mt-1">{label}</p>
              </button>
            ))}
          </div>
        </div>

        {/* This week: totals and minutes per day in one card */}
        <div className="wf-rise" style={{ animationDelay: `${0.07}s` }}>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-text-secondary mb-2.5">This week</p>
          <div className="rounded-[20px] p-4" style={{ border: '1px solid transparent', background: 'var(--hc-card-bg)', boxShadow: 'var(--hc-card-shadow)' }}>
            <div className="grid grid-cols-3 gap-2 mb-4">
              {[
                { v: String(weeklySummary?.workoutsCompleted ?? 0), l: 'workouts' },
                { v: String(volumeData.reduce((a, d) => a + d.minutes, 0)), l: 'minutes' },
                { v: (weeklySummary?.volumeKg ?? 0).toLocaleString(), l: `${weightUnit} lifted` },
              ].map((x) => (
                <div key={x.l}>
                  <p className="text-2xl font-black italic text-white leading-none tabular-nums">{x.v}</p>
                  <p className="text-[11px] text-text-tertiary mt-1">{x.l}</p>
                </div>
              ))}
            </div>
            {loading ? <Skeleton className="h-28 rounded-xl" /> : <WeeklyActivityChart data={volumeData} />}
            <p className="text-[10px] text-text-tertiary mt-2">Minutes trained each day, Monday to Sunday.</p>
          </div>
        </div>

        {/* Weight Tracker */}
        <div className="wf-rise" style={{ animationDelay: `${0.08}s` }}>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-text-secondary">Body Weight</h2>
            <Button size="sm" variant="ghost" onClick={() => setWeightModal(true)}>
              <Plus className="w-3.5 h-3.5" /> Log Weight
            </Button>
          </div>
          <Card className="p-4" style={{ border: '1px solid transparent', background: 'var(--hc-card-bg)', boxShadow: 'var(--hc-card-shadow)' }}>
            {profile?.currentWeightKg ? (
              <>
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-green-400/10 rounded-xl">
                    <Scale className="w-5 h-5 text-green-400" />
                  </div>
                  <div>
                    <p className="text-2xl font-black text-white">{weightUnit === 'lbs' ? kgToLbs(profile.currentWeightKg) : profile.currentWeightKg} <span className="text-sm text-text-secondary">{weightUnit}</span></p>
                    <p className="text-xs text-text-tertiary">Last logged weight</p>
                  </div>
                </div>
                {weightHistory.length >= 2 && (
                  <div className="mt-3">
                    <WeightHistoryChart data={weightHistory} unit={(profile?.weightUnit as 'kg' | 'lbs') ?? 'kg'} />
                  </div>
                )}
              </>
            ) : (
              <div className="text-center py-4">
                <Scale className="w-8 h-8 text-text-tertiary mx-auto mb-2" />
                <p className="text-text-secondary text-sm">No weight logged yet</p>
                <Button size="sm" className="mt-3" onClick={() => setWeightModal(true)}>Log First Weigh-In</Button>
              </div>
            )}
          </Card>
        </div>

        </>)}
        {tab === 'photos' && (<>
        {/* Body Progress Photos — private, only visible to this user and admin/trainer */}
        <div className="wf-rise" style={{ animationDelay: `${0.09}s` }}>
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <div className="flex items-center gap-1.5">
              <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-text-secondary">Body Photos</h2>
              <Lock className="w-3 h-3 text-text-tertiary" />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {photos.length >= 2 && (
                <Button
                  size="sm"
                  variant={compareMode ? 'primary' : 'ghost'}
                  onClick={() => { setCompareMode((v) => !v); setCompareIds([]); }}
                >
                  <GitCompare className="w-3.5 h-3.5" /> Compare
                </Button>
              )}
              <Button size="sm" variant="ghost" loading={uploadingPhoto} onClick={() => photoInputRef.current?.click()}>
                <Plus className="w-3.5 h-3.5" /> Add Photo
              </Button>
            </div>
            <input ref={photoInputRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoSelected} />
          </div>
          <Card className="p-4" style={{ border: '1px solid transparent', background: 'var(--hc-card-bg)', boxShadow: 'var(--hc-card-shadow)' }}>
            <p className="text-xs text-text-tertiary mb-3 flex items-center gap-1.5">
              <Lock className="w-3 h-3" /> Private — only visible to you
            </p>
            {compareMode && (
              <p className="text-xs text-accent mb-3">
                {compareIds.length === 0 && 'Pick two photos to compare.'}
                {compareIds.length === 1 && 'Pick one more photo.'}
                {compareIds.length === 2 && 'Ready — tap "View Comparison" below.'}
              </p>
            )}
            {photos.length === 0 ? (
              <div className="text-center py-4">
                <Camera className="w-8 h-8 text-text-tertiary mx-auto mb-2" />
                <p className="text-text-secondary text-sm">No progress photos yet</p>
                <Button size="sm" className="mt-3" loading={uploadingPhoto} onClick={() => photoInputRef.current?.click()}>
                  Add Your First Photo
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {photos.map((p) => {
                  const date = photoDate(p);
                  const selected = compareIds.includes(p.id);
                  return (
                    <div
                      key={p.id}
                      className="relative cursor-pointer"
                      onClick={() => compareMode ? togglePhotoSelect(p.id) : setPhotoViewer(p)}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={p.photoUrl}
                        alt="Progress"
                        className={`w-full aspect-square object-cover rounded-lg ${selected ? 'ring-2 ring-accent' : ''}`}
                      />
                      {date && (
                        <div className="absolute inset-x-0 bottom-0 rounded-b-lg bg-gradient-to-t from-black/80 to-transparent px-1.5 pt-3 pb-1">
                          <p className="text-[10px] font-bold text-white leading-none">
                            {date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                          </p>
                          {p.weightKg && <p className="text-[9px] text-white/70 leading-none mt-0.5">{formatBodyWeight(p.weightKg, weightUnit)}</p>}
                        </div>
                      )}
                      {compareMode && (
                        <div className={`absolute top-1 right-1 w-4 h-4 rounded-full border flex items-center justify-center ${selected ? 'bg-accent border-accent' : 'border-white/50 bg-black/30'}`}>
                          {selected && <span className="text-[9px] font-bold text-black">{compareIds.indexOf(p.id) + 1}</span>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
          {compareMode && comparePhotos.length === 2 && (
            <Card className="p-4 mt-3" style={{ border: '1px solid transparent', background: 'var(--hc-card-bg)', boxShadow: 'var(--hc-card-shadow)' }}>
              <BeforeAfterSlider
                beforeUrl={comparePhotos[0].photoUrl}
                afterUrl={comparePhotos[1].photoUrl}
                beforeLabel={photoDate(comparePhotos[0])?.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) ?? 'Before'}
                afterLabel={photoDate(comparePhotos[1])?.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) ?? 'After'}
              />
              <p className="text-center text-[10px] text-text-tertiary mt-2">Drag the handle to compare</p>
              {(() => {
                const [a, b] = comparePhotos;
                const dA = photoDate(a), dB = photoDate(b);
                const days = dA && dB ? Math.round((dB.getTime() - dA.getTime()) / (1000 * 60 * 60 * 24)) : null;
                const deltaKg = a.weightKg && b.weightKg ? b.weightKg - a.weightKg : null;
                const weightDelta = deltaKg === null ? null : +(weightUnit === 'lbs' ? kgToLbs(deltaKg) : deltaKg).toFixed(1);
                return (days !== null || weightDelta !== null) && (
                  <p className="text-center text-sm font-bold text-accent mt-3">
                    {days !== null && `${days} day${days === 1 ? '' : 's'} apart`}
                    {weightDelta !== null && ` · ${weightDelta > 0 ? '+' : ''}${weightDelta}${weightUnit}`}
                  </p>
                );
              })()}
            </Card>
          )}
        </div>

        </>)}
        {tab === 'analytics' && (<>
        </>)}
        {tab === 'milestones' && (<>
        <div className="rounded-[20px] p-5 wf-rise" style={{ border: '1px solid transparent', background: 'var(--hc-card-bg)', boxShadow: 'var(--hc-card-shadow)' }}>
          <div className="flex items-end justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-text-secondary">Achievements</p>
              <p className="text-xs text-text-tertiary mt-0.5">Collect. Progress. Excel.</p>
            </div>
            <p className="text-4xl font-black italic text-accent leading-none tabular-nums">{earnedAchievements.size}<span className="text-white"> / {ACHIEVEMENT_DEFS.length}</span></p>
          </div>
          <div className="mt-4"><ProgressBar value={earnedAchievements.size} max={ACHIEVEMENT_DEFS.length} color="accent" size="sm" /></div>
          <p className="text-[10px] uppercase tracking-wider text-text-tertiary mt-2">Unlocked</p>
        </div>
        {/* Achievements */}
        <div className="wf-rise" style={{ animationDelay: `${0.15}s` }}>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-text-secondary">Achievements</h2>
            <Badge variant="accent">{earnedAchievements.size}/{ACHIEVEMENT_DEFS.length}</Badge>
          </div>

          {/* Category grouping */}
          {(['workouts', 'streak', 'power', 'time', 'nutrition'] as const).map((cat) => {
            const catDefs = ACHIEVEMENT_DEFS.filter((d) => d.category === cat);
            const catLabels: Record<string, string> = {
              workouts: '💪 Workouts', streak: '🔥 Streaks', power: '⚡ Fitness Level',
              time: '🕐 Timing', nutrition: '🥗 Nutrition',
            };
            return (
              <div key={cat} className="mb-4">
                <p className="text-xs text-text-tertiary uppercase tracking-wider mb-2">{catLabels[cat]}</p>
                <div className="grid grid-cols-2 gap-2">
                  {catDefs.map((a) => {
                    const earned = earnedAchievements.has(a.id);
                    return (
                      <Card key={a.id} className={`p-3.5 transition-all ${earned ? 'border-yellow-400/30' : 'opacity-35'}`}>
                        <div className="text-2xl mb-1.5">{a.icon}</div>
                        <p className="text-sm font-bold text-white leading-tight">{a.title}</p>
                        <p className="text-xs text-text-secondary mt-0.5">{a.desc}</p>
                        {earned && <Badge variant="success" className="mt-2 text-[10px]">Earned ✓</Badge>}
                      </Card>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        </>)}
        {tab === 'analytics' && (<>
        {/* Month calendar: tap a day for its sessions, step back for older months */}
        <div className="wf-rise" style={{ animationDelay: `${0.18}s` }}>
          <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-text-secondary mb-3">Training calendar</h2>
          <TrainingCalendar />
        </div>

        {/* Waist, chest, hips, arm, thigh over time */}
        <MeasurementsCard />
        </>)}
      </div>

      {/* Details behind the level card and the stat tiles */}
      <Modal open={detail !== null} onClose={() => setDetail(null)} title={detail === 'level' ? 'Fitness level' : detail === 'workouts' ? 'Workouts per week' : detail === 'streak' ? 'Your streak' : 'Body weight'}>
        {detail === 'level' && (
          <div>
            <div className="relative mx-auto w-40 h-40">
              <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                <circle cx="50" cy="50" r="43" fill="none" stroke="var(--progress-track)" strokeWidth="6" />
                <circle cx="50" cy="50" r="43" fill="none" stroke="var(--accent)" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${(xpInLevel / Math.max(1, xpPerLevel)) * 270} 270`} style={{ filter: 'drop-shadow(0 0 5px rgb(var(--accent-rgb) / 0.8))' }} />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-5xl font-black italic text-white leading-none tabular-nums">{powerLevel}</span>
                <span className="text-xs font-bold text-accent uppercase tracking-wider mt-1">{tier.title}</span>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 mt-4 text-center">
              {[{ v: `${xpInLevel}/${xpPerLevel}`, l: 'XP this level' }, { v: String(Math.max(0, xpPerLevel - xpInLevel)), l: 'XP to next' }, { v: totalXP.toLocaleString(), l: 'Total XP' }].map((x) => (
                <div key={x.l} className="rounded-xl py-2.5" style={{ background: 'var(--hc-tile-bg)', border: '1px solid var(--hc-tile-border)' }}>
                  <p className="text-base font-black text-white tabular-nums">{x.v}</p><p className="text-[10px] text-text-tertiary">{x.l}</p>
                </div>
              ))}
            </div>
            <p className="text-xs text-text-tertiary mt-3">You earn XP by finishing workouts, logging meals and hitting your streak. Each level takes {xpPerLevel} XP.</p>
          </div>
        )}
        {detail === 'workouts' && (
          <div>
            <p className="text-xs text-text-secondary mb-3">Sessions finished in each of the last 8 weeks. Dates are each week&apos;s Monday.</p>
            <WeeklyActivityChart data={weekBars} />
            <p className="text-sm text-white mt-3"><span className="font-black">{totalWorkouts}</span> workouts in total · <span className="font-black">{weekBars[7].minutes}</span> this week</p>
          </div>
        )}
        {detail === 'streak' && (
          <div>
            <p className="text-4xl font-black italic text-white leading-none">{streak} <span className="text-base not-italic font-semibold text-text-secondary">day{streak === 1 ? '' : 's'} in a row</span></p>
            <p className="text-xs text-text-secondary mt-4 mb-2">Last 14 days</p>
            <div className="grid grid-cols-7 gap-1.5">
              {last14.map(({ d, on }) => (
                <div key={d.getTime()} className="aspect-square rounded-xl flex flex-col items-center justify-center" aria-label={`${d.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}: ${on ? 'trained' : 'rest'}`}
                  style={on ? { background: 'var(--accent)', boxShadow: '0 0 10px rgb(var(--accent-rgb) / 0.5)', color: '#fff' } : { background: 'var(--hc-tile-bg)', border: '1px solid var(--hc-tile-border)', color: 'var(--text-tertiary)' }}>
                  <span className="text-[9px] leading-none">{d.toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
                  <span className="text-xs font-bold leading-tight tabular-nums">{d.getDate()}</span>
                </div>
              ))}
            </div>
            <p className="text-xs text-text-tertiary mt-3">{last14.filter((x) => x.on).length} of the last 14 days trained. Train today to keep the streak going.</p>
          </div>
        )}
        {detail === 'weight' && (
          <div>
            <p className="text-4xl font-black italic text-white leading-none">{formatBodyWeight(profile?.currentWeightKg, weightUnit)}</p>
            {wDelta !== null && weightHistory.length >= 2 && <p className={`text-sm font-semibold mt-1 ${wDelta < 0 ? 'text-success' : 'text-text-secondary'}`}>{wDelta > 0 ? '+' : ''}{wDelta.toFixed(1)} {weightUnit} since {weightHistory[0].date}</p>}
            {weightHistory.length >= 2 ? <div className="mt-3"><WeightHistoryChart data={weightHistory} unit={weightUnit} /></div> : <p className="text-xs text-text-tertiary mt-3">Log your weight twice to see a trend line.</p>}
            <Button className="w-full mt-3 !text-white" onClick={() => { setDetail(null); setWeightModal(true); }}>Log weight</Button>
          </div>
        )}
      </Modal>

      {/* New progress photo: today's weight */}
      <Modal open={!!pendingPhoto} onClose={() => { if (!uploadingPhoto) setPendingPhoto(null); }} title="Your weight today?">
        <div className="space-y-4">
          <p className="text-xs text-text-secondary">Saved with this photo so your before / after shows the real change. It also updates your weight log.</p>
          <div className="relative">
            <input
              type="number"
              step="0.1"
              inputMode="decimal"
              value={photoWeight}
              onChange={(e) => setPhotoWeight(e.target.value)}
              placeholder={weightUnit === 'lbs' ? 'e.g. 180' : 'e.g. 82.5'}
              className="w-full bg-surface border border-white/10 rounded-xl px-4 py-3 pr-14 text-white text-lg font-bold focus:outline-none focus:border-accent/50"
            />
            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm text-text-tertiary">{weightUnit}</span>
          </div>
          <Button fullWidth loading={uploadingPhoto} onClick={savePendingPhoto} className="wf-cta">
            Save photo
          </Button>
        </div>
      </Modal>

      {/* Log Weight Modal */}
      <Modal open={weightModal} onClose={() => setWeightModal(false)} title="Log Body Weight">
        <div className="space-y-4">
          <div>
            <label className="text-xs text-text-secondary mb-2 block">Weight ({weightUnit})</label>
            <input
              type="number"
              step="0.1"
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
              placeholder={weightUnit === 'lbs' ? 'e.g. 180' : 'e.g. 82.5'}
              className="w-full bg-surface border border-white/10 rounded-xl px-4 py-3 text-white text-lg font-bold focus:outline-none focus:border-accent/50"
              autoFocus
            />
          </div>
          <Button fullWidth loading={savingWeight} onClick={handleLogWeight}>
            Save Weight
          </Button>
        </div>
      </Modal>

      {/* Photo Viewer Modal */}
      <Modal open={!!photoViewer} onClose={() => setPhotoViewer(null)} title="Progress Photo">
        {photoViewer && (
          <div className="space-y-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoViewer.photoUrl} alt="Progress" className="w-full rounded-xl" />
            <Button fullWidth variant="ghost" className="text-red-400" onClick={() => handleDeletePhoto(photoViewer)}>
              <Trash2 className="w-4 h-4" /> Delete Photo
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
}
