'use client';
export const dynamic = 'force-dynamic';

import { useState, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import { Moon, Dumbbell, Play, ChevronRight, Crown, CheckCircle2, RotateCcw, Lock, Flame, Mountain, Activity, MousePointerClick, X as XIcon, BicepsFlexed, Sprout, CalendarDays, BarChart3, Zap } from 'lucide-react';
import { programArt, artPath } from '@/lib/programArt';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { withSwaps } from '@/lib/programSwaps';
import { getPrograms, resolveProgram, peekResolvedProgram, getDeletedMockIds, getSystemConfig, getUserCustomPrograms, skipRestDay, peekProgramList, selectPublicPrograms, selectCustomPrograms, invalidateProgramsCache, keepProgramGoing } from '@/lib/firestore';
import { MOCK_PROGRAMS, stripWeekdayPrefix, getNextSession, getLastTrainingSlotIndex, getProgramDayProgress } from '@/lib/programs';
import { lengthShort } from '@/lib/programLength';
import { useAuth } from '@/contexts/AuthContext';
import { useLocalDate } from '@/hooks/useLocalDate';
import { useFeatureAccess } from '@/lib/useFeatureAccess';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Ring } from '@/components/dashboard/Ring';
import { ShareProgramButton } from '@/components/training/ShareProgramButton';
import { SessionPreview } from '@/components/training/SessionPreview';
import { removeQueryParam } from '@/lib/queryParam';
import { useNextProgram } from '@/lib/useNextProgram';
import { currentPlan, planLine } from '@/lib/nextProgram';
import { NextPhasePanel } from '@/components/training/NextPhasePanel';
import type { Program } from '@/types';

const GOAL_ICON: Record<string, React.ElementType> = {
  strength: Dumbbell, hypertrophy: BicepsFlexed, endurance: Mountain, 'weight-loss': Flame, general: Activity,
};
const GOAL_LABEL: Record<string, string> = {
  strength: 'Strength', hypertrophy: 'Muscle', endurance: 'Endurance', 'weight-loss': 'Fat loss', general: 'General',
};
const levelTone: Record<string, 'ok' | 'accent' | 'danger'> = { beginner: 'ok', intermediate: 'accent', advanced: 'danger' };

// One card for every program in either list — same anatomy for built-in,
// admin-published and self-built programs, so the list reads as one set.
//
// MODULE scope, not inside TrainingPage. Declared inside the page it was a
// brand-new component type on every render, so React threw away every row
// and mounted a fresh one each time any state changed — and each fresh
// mount replayed the fade-in below. With five async loads landing at
// different moments (list, custom list, active program, profile snapshots,
// the date hook), the whole list faded in over and over: the flicker.
function ProgramRow({ prog, isActive, saved, locked, index }: {
  prog: Program; isActive: boolean; saved?: { completedWorkouts: number }; locked?: boolean; index: number;
}) {
  const GoalIcon = GOAL_ICON[prog.goal] ?? Dumbbell;
  const gender = (prog as { targetGender?: string }).targetGender;
  const premium = (prog as { isPremium?: boolean }).isPremium;
  const art = programArt(prog as { imageUrl?: string; goal?: string; targetGender?: string });
  const inProgress = !isActive && !!saved && saved.completedWorkouts > 0;
  return (
    <div className="wf-rise" style={{ animationDelay: `${Math.min(index, 6) * 0.04}s` }}>
      <Link href={`/training/${prog.id}`} className={`tr-card ${isActive ? 'is-active' : ''} ${art ? 'has-art' : ''}`}>
        {art && <span className="tr-card-art" style={{ backgroundImage: `url(${art})` }} aria-hidden />}
        <span className="tr-card-ic" aria-hidden><GoalIcon className="w-5 h-5" strokeWidth={2} /></span>
        <div className="tr-card-body">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="tr-card-cat">{GOAL_LABEL[prog.goal] ?? prog.goal}{gender && gender !== 'anyone' ? ` · ${gender}` : ''}</p>
              <h3 className="tr-card-name">{prog.name}</h3>
            </div>
            <ChevronRight className="tr-chev w-5 h-5 flex-shrink-0 mt-0.5" aria-hidden />
          </div>
          <p className="tr-card-desc">{prog.description}</p>
          <div className="tr-card-meta">
            <span><CalendarDays className="w-3.5 h-3.5" aria-hidden />{lengthShort(prog)}</span>
            <span><BarChart3 className="w-3.5 h-3.5" aria-hidden />{prog.daysPerWeek} d/wk</span>
            <span className={`tr-chip tr-lv-${levelTone[prog.level] ?? 'accent'}`}>{levelTone[prog.level] === 'accent' && <Zap className="w-3 h-3" aria-hidden />}{prog.level}</span>
            {isActive && <span className="tr-chip tr-active">Active<i aria-hidden /></span>}
          </div>
          {(inProgress || locked || (premium && !isActive)) && (
            <div className="tr-card-meta">
              {inProgress && <span className="tr-chip tr-continue">Continue · {saved!.completedWorkouts} done<ChevronRight className="w-3.5 h-3.5" aria-hidden /></span>}
              {locked
                ? <span className="tr-chip tr-lv-accent"><Lock className="w-3 h-3" aria-hidden />Upgrade to unlock</span>
                : premium && !isActive && <span className="tr-chip tr-premium"><Crown className="w-3 h-3" aria-hidden />Premium</span>}
            </div>
          )}
        </div>
      </Link>
    </div>
  );
}

export default function TrainingPage() {
  const { user, profile, refreshProfile } = useAuth();
  const [keepingOn, setKeepingOn] = useState(false);
  // One read for the whole list — useFeatureAccess can't be called per
  // program inside the map, since hooks cannot run in a loop.
  const { otherProgramsLocked: programsLockedByPlan, switchesLeft } = useFeatureAccess();
  const router = useRouter();

  /**
   * Arrived here by tapping "Switch Program" on a program page.
   *
   * That button used to push to /training and stop — dropping someone on a
   * list of cards with nothing saying that tapping one IS the switch. It
   * read as a button that did nothing but change screens.
   *
   * Read off window rather than useSearchParams so this needs no Suspense
   * boundary; it is a hint, and a hint that appears a tick after paint is
   * fine. Cleared from the URL on dismissal so a refresh or a back-and-
   * forward does not keep re-announcing it.
   */
  const [switchHint, setSwitchHint] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (new URLSearchParams(window.location.search).get('switch') === '1') setSwitchHint(true);
  }, []);
  const dismissSwitchHint = () => {
    setSwitchHint(false);
    // Only the hint's own flag — rewriting to a bare '/training' threw away
    // every other parameter on the URL with it.
    removeQueryParam('switch');
  };

  // Paint the last list this device saw before the network answers. The
  // fresh list replaces it a moment later; usually it is identical.
  const remembered = useMemo(() => (user ? peekProgramList(user.uid) : null), [user]);
  const [programs, setPrograms] = useState<Program[]>(() => (remembered ? selectPublicPrograms(remembered) as Program[] : []));
  const [customPrograms, setCustomPrograms] = useState<Program[]>(() => (remembered && user ? selectCustomPrograms(remembered, user.uid) as unknown as Program[] : []));
  const [deletingId, setDeletingId] = useState<string | null>(null);
  /** Deletes one of the member's own built programs (api/programs/custom checks the owner). */
  const deleteBuilt = async (prog: Program) => {
    if (!user || deletingId) return;
    if (profile?.activeProgram?.programId === prog.id) { toast.error('This is your current program. Switch to another one first, then delete it.'); return; }
    if (!window.confirm(`Delete "${prog.name}"? Your logged workouts stay in your history.`)) return;
    setDeletingId(prog.id);
    try {
      const res = await fetch(`/api/programs/custom?id=${encodeURIComponent(prog.id)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
      const json = await res.json().catch(() => ({})) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not delete the program. Try again.');
      invalidateProgramsCache();
      setCustomPrograms((list) => list.filter((x) => x.id !== prog.id));
      toast.success('Program deleted');
    } catch (e) { toast.error((e as Error).message); }
    finally { setDeletingId(null); }
  };
  const [loading, setLoading] = useState(remembered === null);
  const [filter, setFilter] = useState<string>('all');

  const activeProgram = profile?.activeProgram;

  // ── Single source of truth for "which day is the user on" — mirrors
  // dashboard and training/[id]. lastCompletedDayIndex is authoritative;
  // programStartDate is never used for display/navigation.
  // Reactive — flips at local midnight / on foreground, so the rest-day card
  // below is recomputed instead of frozen at whatever day the page first
  // rendered on.
  const localDateStr = useLocalDate();
  const completedWorkouts = activeProgram?.completedWorkouts ?? 0;
  const lastCompleted = activeProgram?.lastCompletedDayIndex !== undefined
    ? activeProgram.lastCompletedDayIndex
    : (completedWorkouts > 0 ? completedWorkouts - 1 : -1);
  const workedOutToday = completedWorkouts > 0 && profile?.statsCache?.lastWorkoutDate === localDateStr;

  const [resolvedBase, setResolvedActive] = useState<Program | null>(
    () => peekResolvedProgram(profile?.activeProgram?.programId),
  );
  // With the member's own swaps laid over it (lib/programSwaps).
  const mySwaps = activeProgram ? profile?.programSwaps?.[activeProgram.programId] : undefined;
  const resolvedActive = useMemo(() => withSwaps(resolvedBase, mySwaps), [resolvedBase, mySwaps]);
  // Whether the resolve has FINISHED — distinct from whether it found
  // anything. The card below keys on the activeProgram pointer stored on the
  // user doc, which outlives the program it points at: a program that has
  // since been deleted (or a built-in removed from the seed data) leaves a
  // member enrolled in something that no longer resolves, and they'd get a
  // card with no sessions and no way out of it.
  const [activeResolved, setActiveResolved] = useState(false);
  // Saved (non-active) per-program progress, keyed by programId — powers
  // the "Continue — Week X • Day Y" line on programs other than the
  // currently active one, so switching away and back is visibly
  // non-destructive right from this browse list.
  //
  // Read straight off the profile the auth context already streams — this
  // used to re-fetch the same user document, which arrived a beat after
  // everything else and re-rendered every row a second time.
  const savedProgressMap = useMemo(() => {
    const nonActive: Record<string, { completedWorkouts: number }> = {};
    for (const [pid, p] of Object.entries(profile?.programProgress ?? {})) {
      if (pid !== activeProgram?.programId) nonActive[pid] = { completedWorkouts: p.completedWorkouts ?? 0 };
    }
    return nonActive;
  }, [profile?.programProgress, activeProgram?.programId]);
  // Shared resolver (Firestore-first, seed fallback) — this used to prefer
  // the built-in seed copy over the admin's saved Firestore edits, the
  // exact opposite precedence of the program detail page, which is how two
  // screens ended up disagreeing about the same program's schedule.
  //
  // Keyed on the program ID, not the activeProgram object. That object is a
  // fresh identity on every profile snapshot — every completed set, every
  // metadata tick — so keying on it re-fetched the full program document
  // and flipped the card through its loading state each time.
  const activeProgramId = activeProgram?.programId;
  useEffect(() => {
    if (!activeProgramId) { setResolvedActive(null); return; }
    setActiveResolved(false);
    let alive = true;
    resolveProgram(activeProgramId)
      .then((p) => { if (alive) { setResolvedActive(p); setActiveResolved(true); } })
      .catch(() => { if (alive) { setResolvedActive(null); setActiveResolved(true); } });
    return () => { alive = false; };
  }, [activeProgramId]);

  // getNextSession skips stale rest slots (deadlock fix) — same shared
  // logic as the dashboard card and program detail page. Always points at
  // the next not-yet-completed day regardless of workedOutToday — training
  // twice in one day is allowed, not blocked until the calendar date rolls
  // over (see training/[id]/page.tsx for the full rationale).
  const nextSession = resolvedActive && activeProgram
    ? getNextSession(resolvedActive, lastCompleted, profile?.statsCache?.lastWorkoutDate, localDateStr)
    : null;
  const nextAbsIdx = activeProgram ? (nextSession?.index ?? lastCompleted + 1) : 0;
  const todayDay = nextSession?.day ?? null;
  const isRestToday = nextSession?.isRestToday ?? false;
  const repeatIdx = resolvedActive ? getLastTrainingSlotIndex(resolvedActive, lastCompleted) : null;
  // Progress in DAYS, rest days included — "Day 9 of 84". See
  // getProgramDayProgress for why sessions stopped being the headline.
  const dayProgress = activeProgram ? getProgramDayProgress(resolvedActive, activeProgram, nextAbsIdx) : null;
  const pct = dayProgress?.pct ?? 0;
  const programFinished = dayProgress?.finished ?? false;
  // The chain: once this program is in its last stretch the next one is
  // decided server-side and shown here, so finishing never lands on a
  // library. See lib/nextProgram.
  const nextPlan = currentPlan(profile?.nextProgram, activeProgram?.programId);
  useNextProgram({ user, activeProgramId: activeProgram?.programId, pct, finished: programFinished, plan: profile?.nextProgram, ready: !!resolvedActive });
  const [skippingRest, setSkippingRest] = useState(false);
  const handleSkipRest = async () => {
    if (!user || !activeProgram?.programId || !nextSession?.isRestToday) return;
    setSkippingRest(true);
    try {
      const res = await skipRestDay(user.uid, activeProgram.programId, nextSession.index);
      if (!res.ok) {
        toast.error(
          res.reason === 'locked'
            ? 'Your trial covers a limited number of days — upgrade to keep going.'
            : res.reason === 'not-a-rest-day'
            ? 'That session is a workout, not a rest day.'
            : 'Could not skip the rest day. Try again.'
        );
      }
    } catch { toast.error('Could not skip the rest day. Try again.'); }
    finally { setSkippingRest(false); }
  };

  useEffect(() => {
    // deletedMocks was missing here. This list filtered hidden built-ins and
    // ignored permanently deleted ones entirely — it only looked correct
    // because "Delete forever" was reachable only for already-hidden
    // programs, so every deleted id happened to also be a hidden id. That is
    // a coincidence of one screen's flow, not a guarantee, and the moment it
    // stopped holding, deleted programs would have reappeared for every user
    // while the admin panel insisted they were gone. The landing page's
    // /api/public/programs already filtered both.
    Promise.all([
      getPrograms(),
      getDeletedMockIds().catch(() => [] as string[]),
      getSystemConfig().catch(() => null),
    ])
      .then(([firestoreProgs, deletedIds, cfg]) => {
        const fp = firestoreProgs as unknown as Program[];
        const fpIds = new Set(fp.map((p) => p.id));
        // Once the built-ins have been imported into the database, the
        // bundled copies are not a source of programs any more — the admin
        // panel is. Merging them back in would resurrect anything deleted
        // since, which is the whole thing the import exists to end.
        const suppressed = new Set(deletedIds);
        const mocks = cfg?.builtinsImported
          ? []
          : MOCK_PROGRAMS.filter((m) => !fpIds.has(m.id) && !suppressed.has(m.id));
        setPrograms([...fp, ...mocks as Program[]]);
      })
      .catch(() => setPrograms(MOCK_PROGRAMS))
      .finally(() => setLoading(false));
  }, []);

  // Personal "Build Your Own" programs never show up in the public browse
  // list above (by design — they're not other users' business), but that
  // used to mean switching away from one made it look gone forever. It was
  // never deleted, just unreachable. Listed here so the user always has a
  // way back to anything they've built.
  useEffect(() => {
    if (!user) { setCustomPrograms([]); return; }
    getUserCustomPrograms(user.uid)
      .then((progs) => setCustomPrograms(progs as unknown as Program[]))
      .catch(() => setCustomPrograms([]));
  }, [user]);

  const filtered = filter === 'all' ? programs : programs.filter((p) => p.goal === filter || p.level === filter);
  // Show a handful, not the whole catalogue. This is a browsing improvement
  // rather than a loading one — the list arrives in a single request and the
  // cards carry no images, so nothing is deferred by showing fewer. What it
  // does buy is a screen you can take in at a glance instead of a long scroll
  // past every program to reach the filters you actually wanted.
  const PROGRAMS_PAGE = 4;
  const [visibleCount, setVisibleCount] = useState(PROGRAMS_PAGE);
  const visible = filtered.slice(0, visibleCount);
  const remaining = filtered.length - visible.length;

  // Changing the filter re-shows the first page — otherwise picking a filter
  // after "Load more" leaves an expanded count applied to a different, often
  // much shorter list, and the button vanishes for no visible reason.
  useEffect(() => { setVisibleCount(PROGRAMS_PAGE); }, [filter]);

  return (
    <div className="relative">
      <div className="relative">
      <Header title="Training" />
      <div className="px-4 pb-4 space-y-4">
        <section className="tr-hero wf-dark" aria-label="Training" style={artPath('hero') ? { ['--tr-hero' as string]: `url(${artPath('hero')})` } : undefined}>
          <h1>Training</h1>
          <p>Plan. Train. Progress.</p>
          <i aria-hidden />
        </section>
        {/* Active program */}
        <div className="wf-rise">
          {activeProgram && activeResolved && !resolvedActive ? (
            <Card glass className="p-5">
              <p className="text-[10px] font-bold uppercase tracking-wide text-text-tertiary">Active program</p>
              <h3 className="text-lg font-extrabold text-white mt-1">This program has been removed</h3>
              <p className="text-text-secondary text-sm mt-1">Your progress is safe. Pick another program below to carry on.</p>
            </Card>
          ) : activeProgram ? (
            <Card glass className="relative overflow-hidden p-5 border-accent/40 shadow-[0_0_44px_-10px_rgb(var(--accent-rgb)/0.5)]">
              {/* Ember wash + hairline grid — the home hero's surface, so the
                  active program is unmistakably the live object on this tab
                  and the browse list below reads as the library. */}
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background: [
                    'radial-gradient(110% 120% at 100% 0%, rgb(var(--accent-rgb) / 0.24) 0%, transparent 55%)',
                    'linear-gradient(rgb(var(--accent-rgb) / 0.06) 1px, transparent 1px)',
                    'linear-gradient(90deg, rgb(var(--accent-rgb) / 0.06) 1px, transparent 1px)',
                  ].join(','),
                  backgroundSize: '100% 100%, 22px 22px, 22px 22px',
                }}
              />
              <div className="relative">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.18em] text-accent">
                    <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" /> Active program
                  </p>
                  <h3 className="text-[22px] font-black text-white leading-tight mt-1 truncate">{activeProgram.programName}</h3>
                  {todayDay && isRestToday && (
                    <p className="text-text-secondary text-sm mt-1">Rest day — recover, or skip it below</p>
                  )}
                </div>
                {/* An ongoing program has no percentage: the ring shows the week instead. */}
                {dayProgress?.ongoing ? (
                  // A cycle of several weeks fills the ring as the cycle goes; a single repeating week just shows its number.
                  <Ring value={(dayProgress.cycleWeeks ?? 1) > 1 ? (dayProgress.weekInCycle ?? 1) / (dayProgress.cycleWeeks ?? 1) : 1} size={64} stroke={6}>
                    <span className="text-[9px] font-bold uppercase tracking-wider text-text-secondary leading-none block text-center">Week</span>
                    <span className="text-[15px] font-black text-white tabular-nums leading-tight block text-center">
                      {(dayProgress.cycleWeeks ?? 1) > 1 ? <>{dayProgress.weekInCycle ?? 1}<span className="text-[10px] font-bold text-text-secondary">/{dayProgress.cycleWeeks}</span></> : (dayProgress.weekNumber ?? 1)}
                    </span>
                  </Ring>
                ) : (
                  <Ring value={pct / 100} size={64} stroke={6}>
                    <span className="text-[15px] font-black text-white tabular-nums">{pct}<span className="text-[10px] font-bold text-text-secondary">%</span></span>
                  </Ring>
                )}
              </div>
              <div className="flex items-center gap-1.5 mt-3 flex-wrap">
                <Badge variant="accent">{programFinished ? '🎉 Program complete' : dayProgress?.ongoing ? ((dayProgress.cycleWeeks ?? 1) > 1 ? `Cycle ${dayProgress.cycleNumber ?? 1} · Week ${dayProgress.weekInCycle ?? 1} of ${dayProgress.cycleWeeks}` : `Ongoing · Day ${dayProgress.dayNumber}`) : `Day ${dayProgress?.dayNumber ?? 1} of ${dayProgress?.totalDays ?? activeProgram.totalWorkouts}`}</Badge>
                {!programFinished && (
                  <span className="inline-flex items-center h-6 px-2 rounded-full bg-white/6 text-[11px] font-semibold text-text-secondary tabular-nums">
                    {activeProgram.completedWorkouts} session{activeProgram.completedWorkouts !== 1 ? 's' : ''} done
                  </span>
                )}
                {workedOutToday && (
                  <Badge variant="success"><CheckCircle2 className="w-3 h-3 inline mr-0.5" />Day {Math.max(1, completedWorkouts)} done today</Badge>
                )}
              </div>
              {/* The session itself, not just its name: the same kit strip and
                  exercise list the home card and the program page show. */}
              {todayDay && !isRestToday && !programFinished && (
                <div className="mt-4">
                  {/* Same header as the program page's Next Workout card:
                      icon, "Up next · Day N", the session name, Start. */}
                  <div className="flex items-center justify-between gap-3 mb-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 flex-shrink-0 rounded-xl flex items-center justify-center bg-gradient-accent text-black shadow-glow-sm">
                        <Dumbbell className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-accent/90">Up next · Day {nextAbsIdx + 1}</p>
                        <p className="text-sm font-bold text-white leading-snug truncate">{stripWeekdayPrefix(todayDay.label)}</p>
                      </div>
                    </div>
                    <Button size="sm" className="!text-white" onClick={() => router.push(`/training/session?programId=${activeProgram.programId}&dow=${nextAbsIdx}`)}>
                      {/* Always "Start": this is the next session, not a repeat of today's. */}
                      <Play className="w-4 h-4" /> Start
                    </Button>
                  </div>
                  <SessionPreview exercises={todayDay.exercises} />
                </div>
              )}
              {/* Still running, next already chosen: one quiet line. */}
              {!programFinished && nextPlan && dayProgress && !dayProgress.ongoing && (
                <p className="mt-3 inline-flex items-center gap-1.5 text-[11px] text-text-secondary">
                  <span className="w-1.5 h-1.5 rounded-full bg-accent shadow-[0_0_8px_rgb(var(--accent-rgb)/0.9)]" />
                  {planLine(nextPlan, dayProgress.totalDays)}
                </p>
              )}
              {/* Finished: the next phase takes the session's place. */}
              {programFinished && (
                <div className="mt-4">
                  <NextPhasePanel plan={nextPlan} finishedProgramId={activeProgram.programId} lifetimeSessions={profile?.statsCache?.totalWorkouts} />
                  {/* Also here, for a member who closed the finish card: stay on
                      this program with no end, the final phase repeating. */}
                  <Button fullWidth variant="ghost" className="mt-2" loading={keepingOn}
                    onClick={async () => {
                      if (!user) return;
                      setKeepingOn(true);
                      try { await keepProgramGoing(user.uid, activeProgram.programId); await refreshProfile(); toast.success('Program keeps going. Same plan, heavier every week.'); }
                      catch { toast.error('Could not save that. Try again.'); }
                      finally { setKeepingOn(false); }
                    }}>
                    Keep going on this program
                  </Button>
                </div>
              )}
              <div className="mt-4 space-y-2">
                {todayDay && (isRestToday ? (
                  <Button
                    fullWidth
                    variant="secondary"
                    loading={skippingRest}
                    onClick={handleSkipRest}
                    /* Same two-line treatment as the dashboard's card, and for
                       the same reason: the session name is long enough to wrap,
                       and a wrapped label strands the icon at the far edge.
                       h-auto lets the second line grow the button. */
                    className="h-auto"
                  >
                    <span className="flex flex-col items-center gap-0.5 leading-tight">
                      <span className="flex items-center gap-2">
                        <Moon className="w-4 h-4 flex-shrink-0" /> Skip rest day
                      </span>
                      {nextSession?.nextTraining && (
                        <span className="text-[12px] font-semibold opacity-70 text-center">
                          {stripWeekdayPrefix(nextSession.nextTraining.day.label)}
                        </span>
                      )}
                    </span>
                  </Button>
                ) : null)}
                {/* Three possible buttons (Repeat is conditional), so the grid
                    column count matches how many are actually present —
                    fixing it at 2 left Share alone on its own row whenever
                    Repeat was hidden. */}
                <div className={`grid gap-2 ${workedOutToday && repeatIdx !== null ? 'grid-cols-3' : 'grid-cols-2'}`}>
                  {workedOutToday && repeatIdx !== null && (
                    <Button size="sm" variant="ghost" className="justify-center" onClick={() => router.push(`/training/session?programId=${activeProgram.programId}&dow=${repeatIdx}`)}>
                      <RotateCcw className="w-4 h-4" /> Repeat
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" className="justify-center" onClick={() => router.push(`/training/${activeProgram.programId}`)}>
                    View program
                  </Button>
                  <ShareProgramButton programId={activeProgram.programId} programName={activeProgram.programName} />
                </div>
              </div>
              </div>
            </Card>
          ) : (
            <Card glass className="p-5">
              <p className="text-[10px] font-bold uppercase tracking-wide text-text-tertiary">No active program</p>
              <h3 className="text-lg font-extrabold text-white mt-1">Pick your fight.</h3>
              <p className="text-text-secondary text-sm mt-1">Choose a program below and your first session is written before you get to the gym.</p>
            </Card>
          )}
        </div>

        {/* Train your own way */}
        <div className="grid grid-cols-2 gap-2.5">
          <Link href="/training/free" className="tr-quick">
            {artPath('free') ? <span className="tr-quick-art" style={{ backgroundImage: `url(${artPath('free')})` }} aria-hidden /> : <span className="tr-quick-ic" aria-hidden><Dumbbell className="w-6 h-6" /></span>}
            <span className="tr-quick-txt"><b>Free workout</b><small>Pick today&apos;s exercises and go</small></span>
            <span className="tr-go" aria-hidden><ChevronRight className="w-4 h-4" /></span>
          </Link>
          <Link href="/training/build" className="tr-quick">
            <span className="tr-cal" aria-hidden>{Array.from({ length: 12 }, (_, i) => <i key={i} className={[1, 2, 4, 5, 7, 9, 10].includes(i) ? 'on' : ''} />)}</span>
            <span className="tr-quick-txt"><b>AI program</b><small>Built around your answers</small></span>
            <span className="tr-go" aria-hidden><ChevronRight className="w-4 h-4" /></span>
          </Link>
        </div>

        {/* My Built Programs */}
        {customPrograms.length > 0 && (
          <div>
            <p className="sr-h mb-2">My built programs</p>
            <div className="space-y-2.5">
              {customPrograms.map((prog, i) => (
                <div key={prog.id}>
                  <ProgramRow prog={prog} index={i} isActive={activeProgram?.programId === prog.id} saved={savedProgressMap[prog.id]} />
                  <div className="mt-1 ml-1 flex items-center gap-4">
                    <Link href={`/training/build?id=${prog.id}`} className="text-xs font-bold text-accent">Edit</Link>
                    {/* Only ever a program this account built: the list is the member's own, and the server checks the owner again. */}
                    <button type="button" data-testid="delete-built" disabled={deletingId === prog.id} onClick={() => deleteBuilt(prog)} className="text-xs font-bold text-danger disabled:opacity-50">
                      {deletingId === prog.id ? 'Deleting…' : 'Delete'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Filters */}
        {/* Free-standing chips, no track around them: the lit one is the
            filter, the rest sit quietly on glass. */}
        <div className="-mx-4 px-4 overflow-x-auto no-scrollbar">
          <div className="flex gap-2 w-max pb-0.5" role="group" aria-label="Filter programs">
            {([['all', 'All', null], ['strength', 'Strength', Dumbbell], ['hypertrophy', 'Muscle', BicepsFlexed], ['weight-loss', 'Fat loss', Flame], ['beginner', 'Beginner', Sprout], ['intermediate', 'Intermediate', Zap], ['advanced', 'Advanced', Mountain]] as const).map(([f, label, Icon]) => (
              <button key={f} onClick={() => setFilter(f)} aria-pressed={filter === f} className={`tr-filter ${filter === f ? 'on' : ''}`}>
                {Icon && <Icon className="w-4 h-4" aria-hidden />}{label}
              </button>
            ))}
          </div>
        </div>

        {/* Programs */}
        <div>
          {/* Shown only to someone who came here to switch. Deliberately a
              panel rather than a toast: a toast is gone in four seconds,
              and this has to still be on screen while they read down a
              list of twelve programs deciding. */}
          {switchHint && (
            <div className="relative overflow-hidden rounded-2xl border border-accent/30 bg-accent/[0.07] p-4 mb-3 wf-rise">
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 opacity-60"
                style={{
                  backgroundImage:
                    'radial-gradient(80% 60% at 100% 0%, rgb(var(--accent-rgb) / 0.12), transparent 60%),' +
                    'linear-gradient(rgb(var(--accent-rgb) / 0.05) 1px, transparent 1px),' +
                    'linear-gradient(90deg, rgb(var(--accent-rgb) / 0.05) 1px, transparent 1px)',
                  backgroundSize: '100% 100%, 22px 22px, 22px 22px',
                }}
              />
              <div className="relative flex items-start gap-3">
                <span className="w-8 h-8 rounded-xl bg-accent/15 flex items-center justify-center flex-shrink-0">
                  <MousePointerClick className="w-4 h-4 text-accent" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="wf-readout text-[10px] font-bold text-accent">Switching program</p>
                  <p className="text-sm text-white font-semibold mt-1 leading-snug">
                    Pick any program below to switch to it.
                  </p>
                  <p className="text-[11px] text-text-secondary mt-1 leading-relaxed">
                    Your current progress is saved under its own program — come back to it any time and
                    carry on exactly where you stopped.
                  </p>
                </div>
                <button
                  onClick={dismissSwitchHint}
                  aria-label="Dismiss"
                  className="p-1 -m-1 text-text-tertiary hover:text-white transition-colors flex-shrink-0"
                >
                  <XIcon className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between px-0.5 mb-2">
            <div className="min-w-0">
              <p className="sr-h">Programs</p>
              {/* The standing affordance, for everyone — not just people who
                  arrived via the switch button. The rows always were
                  tappable; nothing on screen ever said so. */}
              <p className="text-[11px] text-text-tertiary mt-0.5">Tap any one to switch — progress is kept per program.</p>
            </div>
            {!loading && <p className="text-[11px] text-text-tertiary tabular-nums flex-shrink-0 ml-3">{filtered.length} available</p>}
          </div>
          {loading ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}
            </div>
          ) : (
            <div className="tr-grid">
              {visible.map((prog, i) => {
                const isActive = activeProgram?.programId === prog.id;
                // Locked programs stay in the list, badged, with their real
                // description — hiding them hides the reason to upgrade.
                // A padlock only once the switch allowance is spent. Until
                // then every program is reachable, at the cost of a switch,
                // and a lock icon on something you can open is a lie.
                const isLockedByPlan = programsLockedByPlan && switchesLeft === 0 && !isActive;
                return <ProgramRow key={prog.id} prog={prog} index={i} isActive={isActive} saved={savedProgressMap[prog.id]} locked={isLockedByPlan} />;
              })}
            </div>
          )}
          {!loading && remaining > 0 && (
            <div className="mt-2.5">
              <Button fullWidth variant="secondary" onClick={() => setVisibleCount((n) => n + PROGRAMS_PAGE)}>
                Load more ({remaining})
              </Button>
            </div>
          )}
        </div>
      </div>
      </div>
    </div>
  );
}
