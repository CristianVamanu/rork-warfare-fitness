'use client';
export const dynamic = 'force-dynamic';

import { bumpWeekCount } from '@/lib/weekCount';
import { saveWorkoutEnergyToHealth } from '@/lib/native/health';
import { activeWorkoutKcal } from '@/lib/workoutEnergy';
import { primeBeep, beepTick, beepGo, beepDone } from '@/lib/countdownBeep';
import { createPortal } from 'react-dom';
import { isTimedHold, holdSecondsFromReps } from '@/lib/timedHold';
import { nativeBillingBlocked } from '@/lib/native/billing';
import { easedSets } from '@/lib/recoveryEase';
import { maybeAskForReview } from '@/lib/native/review';
import { newWorkoutEventId, queueWorkout, dequeueWorkout, isOfflineError } from '@/lib/workoutOutbox';
import { calcWorkoutXP, xpToPowerLevel } from '@/lib/xp';
import { lbsToKg } from '@/lib/utils';
import { ExerciseProgressCard } from '@/components/workout/ExerciseProgressCard';
import { useState, useEffect, useLayoutEffect, useCallback, useRef, useMemo, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, Check, CheckCircle, Timer, AlertTriangle, ChevronLeft, ChevronRight,
  FastForward, SkipForward, Plus, Minus, Dumbbell, Zap, Play, Pause, RotateCcw, Info, Lock, Crown, ArrowLeftRight,
  Link2, SlidersHorizontal, MoreHorizontal,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { resolveProgram, getExerciseHistory, getMembershipConfig, getExerciseVideos } from '@/lib/firestore';
import { suggestFromHistory, planFor, memberStep } from '@/lib/progression';
import { useHealthHistory } from '@/lib/useHealthHistory';
import { exerciseKey, sameExercise } from '@/lib/exerciseName';
import { trainingContext } from '@/lib/trainingContext';
import { swapOptions } from '@/lib/exerciseSwap';
import { withSwaps, isSwappable, repsFor, sameWords, videoSwaps, type SwapMap } from '@/lib/programSwaps';
import { saveProgramSwap, removeProgramSwap } from '@/lib/programSwapsStore';
import { cleanAreas, flaggedAreas, areaLabel, isSessionMinutes, estimateSessionMinutes, shortSessionKeep, SESSION_SLACK_MINUTES } from '@/lib/sessionFit';
import { getProgramDayForDow } from '@/lib/programs';
import { getProgramDayLimit } from '@/lib/membership';
import { completeWorkout } from '@/lib/actions';
import { trackEvent } from '@/lib/analytics';
import { WorkoutShareCard } from '@/components/workout/WorkoutShareCard';
import { StrengthResults } from '@/components/strength/StrengthResults';
import { scoreWorkoutRemote } from '@/lib/strength/client';
import type { WorkoutScore } from '@/lib/strength/server';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { startFor } from '@/lib/startWeight';
import { fetchAhead } from '@/lib/demo3d/ahead';
import { libraryFinder } from '@/lib/demo3d/key';
import { SetLogger, TipLine, type FormTip } from '@/components/workout/SetLogger';
import { KitIcon } from '@/components/workout/KitIcon';
import { kitOf, usesPlates } from '@/lib/kit';
import { ExerciseHero } from '@/components/workout/ExerciseHero';
import { PlateCalculatorButton } from '@/components/workout/PlateCalculator';
import type { Exercise, Program, ExerciseVideo } from '@/types';
import { parseDistance, type DistanceUnit } from '@/lib/distance';
import { supersetRange, supersetStep, detectSupersets, toggleSuperset } from '@/lib/supersets';

// ─── Types ──────────────────────────────────────────────────────────────────

type SetStatus = 'pending' | 'active' | 'completed' | 'skipped';

interface SetState {
  weight: number;
  reps: number;
  status: SetStatus;
  // Progressive-overload hint from the user's last logged performance of
  // this exercise/set — display-only, never auto-applied, so it can't
  // silently change what actually gets saved. `lastWeight`/`lastReps` are
  // what was actually logged last time; `weight`/`reps` are the suggested
  // next attempt (bumped up if the target reps were hit last time).
  /** The app filled the weight in: 'guess' may still be replaced by a suggestion. Undefined: not filled in yet. */
  seeded?: 'guess' | 'set';
  suggestion?: { weight: number; reps: number; lastWeight: number; lastReps: number; reason?: string; kind?: 'increase' | 'repeat' | 'deload' | 'hold' };
  // Distance-mode logging (ruck marches, timed runs) — the actual distance
  // covered (defaults to the exercise's target, editable) and the elapsed
  // time from the in-session stopwatch. Pace is derived from these, never
  // stored separately, so it can't drift out of sync.
  distanceValue?: number;
  elapsedSeconds?: number;
  /** Warm-up sets are saved but never rated (Strength Ranks). */
  warmup?: boolean;
  /** Reps in reserve, optional. 4 means four or more. */
  rir?: number;
}

interface ExState {
  /** Original exercise name when the member swapped it. */
  swappedFrom?: string;
  /** The swap is saved for the whole program, not only today. */
  swapSaved?: boolean;
  /** The program's own reps, before any swap changed them. */
  programReps?: number | string;
  id: string;
  name: string;
  targetSets: number;
  targetReps: number;
  restSeconds: number;
  muscleGroup?: string;
  isCardio: boolean;
  cardioDurationSeconds: number;
  isDistance: boolean;
  targetDistanceValue: number;
  targetDistanceUnit: DistanceUnit;
  isHiit: boolean;
  hiitWorkSeconds: number;
  hiitRestSeconds: number;
  hiitRounds: number;
  sets: SetState[];
  notes?: string;
  rpe?: number;
  videoUrl?: string;
}

// Parses a distance target out of a reps string like "5 miles", "3km",
// "10 km" — used to detect ruck marches / timed runs that should get the
// distance+stopwatch logging UI instead of a fixed-duration countdown.
// Returns null for anything that isn't phrased as a distance (e.g. "20 min",
// a plain rep count), so those keep using the existing duration timer.
// ─── Defaults ───────────────────────────────────────────────────────────────

const DEFAULT_EXERCISES: Exercise[] = [
  { id: 'e1', name: 'Barbell Back Squat', sets: 4, reps: 5, restSeconds: 180, muscleGroup: 'legs' },
  { id: 'e2', name: 'Romanian Deadlift', sets: 3, reps: 8, restSeconds: 120, muscleGroup: 'hamstrings' },
  { id: 'e3', name: 'Leg Press', sets: 3, reps: 10, restSeconds: 90, muscleGroup: 'legs' },
  { id: 'e4', name: 'Leg Curl', sets: 3, reps: 12, restSeconds: 60, muscleGroup: 'hamstrings' },
];

// Word-boundary matched, not substring — a plain .includes() check here
// previously misclassified strength exercises like "Barbell Row", "Cable
// Row", and "Farmer's Walk" as cardio (they contain "row"/"walk"), showing
// a timer instead of sets/reps. Word boundaries stop that false match while
// still catching "Rowing Machine" or "Brisk Walk". This is now only a
// fallback for exercises the admin hasn't explicitly tagged — isCardio set
// in the program builder always wins (checked first below).
//
// 'walk'/'walking' were dropped from this list entirely: as a WHOLE word
// (not substring) it still matched "Walking Lunge" — a strength movement,
// not cardio — showing a timer instead of sets/reps. No seed program uses
// "walk" for an actual cardio activity without also using "jog" (e.g.
// "Brisk Walk / Jog"), so those still classify correctly without it.
const CARDIO_KEYWORDS = [
  'run', 'running', 'jog', 'jogging', 'sprint',
  'cardio', 'bike', 'biking', 'cycling', 'cycle', 'rowing',
  'swim', 'swimming', 'elliptical', 'treadmill', 'stairmaster', 'hiit',
  'jump rope', 'skipping', 'rucking', 'ruck', 'hike', 'hiking',
];

function isCardioExercise(ex: Exercise): boolean {
  // A hold (plank, wall sit, reps written as "30s") always runs on the timer,
  // even when a program saved it as plain sets x reps: "Plank, 30 reps" is
  // never what was meant.
  if (isTimedHold(ex)) return true;
  if (ex.isCardio !== undefined) return ex.isCardio;
  const nameLower = ex.name.toLowerCase();
  return CARDIO_KEYWORDS.some((kw) => new RegExp(`\\b${kw}\\b`).test(nameLower));
}

function buildExState(exercises: Exercise[]): ExState[] {
  return exercises.map((ex) => {
    const cardio = isCardioExercise(ex);
    const distance = cardio ? parseDistance(ex.reps) : null;
    const targetReps = typeof ex.reps === 'number' ? ex.reps : parseInt(String(ex.reps)) || 8;
    // For cardio, treat reps as minutes unless cardioDurationSeconds is
    // explicitly set — EXCEPT this assumption breaks completely for
    // interval-style cardio (sets > 1). An AI-generated "8 sets" stationary
    // bike workout describing 30-second sprints has no way to say that
    // through this field other than reps=30, but "minutes" x 8 sets is 4
    // hours — physically impossible for a single exercise entry, and
    // exactly the bug reported live (an AI scan-and-go workout showing
    // "8 sets of 30 minutes" for bike intervals). If treating reps as
    // MINUTES would make this one exercise's total working time exceed a
    // generous 45-minute ceiling, reps almost certainly meant SECONDS
    // instead — reinterpret it that way rather than trusting the minutes
    // assumption into an impossible result. Single-set steady-state cardio
    // (a 45-minute walk, sets=1) is unaffected: it can't cross this
    // threshold from one set alone unless it's already implausible anyway.
    const rawMinutesGuess = targetReps * 60;
    const MAX_PLAUSIBLE_TOTAL_SECONDS = 45 * 60;
    const cardioDuration = ex.cardioDurationSeconds ?? (
      isTimedHold(ex) ? holdSecondsFromReps(ex.reps)
      : ex.sets > 1 && rawMinutesGuess * ex.sets > MAX_PLAUSIBLE_TOTAL_SECONDS
        ? targetReps
        : rawMinutesGuess
    );
    const sets: SetState[] = Array.from({ length: ex.sets }, (_, i) => ({
      weight: 0,
      reps: targetReps,
      status: i === 0 ? 'active' : 'pending',
    }));
    return {
      id: ex.id,
      name: ex.name,
      ...(ex.swappedFrom ? { swappedFrom: ex.swappedFrom, swapSaved: true, programReps: ex.programReps } : {}),
      targetSets: ex.sets,
      targetReps,
      restSeconds: ex.restSeconds ?? 90,
      muscleGroup: ex.muscleGroup,
      isCardio: cardio,
      cardioDurationSeconds: cardioDuration,
      isDistance: !!distance,
      targetDistanceValue: distance?.value ?? 0,
      targetDistanceUnit: distance?.unit ?? 'mi',
      isHiit: !!ex.isHiit,
      hiitWorkSeconds: ex.hiitWorkSeconds ?? 30,
      hiitRestSeconds: ex.hiitRestSeconds ?? 30,
      hiitRounds: ex.hiitRounds ?? 8,
      sets,
      notes: ex.notes,
      rpe: ex.rpe,
      videoUrl: ex.videoUrl,
    };
  });
}

/**
 * RPE in words.
 *
 * The number alone is jargon to anyone who has not been coached before, and
 * this app's whole premise is that it coaches you. "Reps in reserve" is the
 * clearest way to say it: how many more you could have done.
 */
function rpeMeaning(rpe: number): string {
  if (rpe <= 6) return 'comfortable, 4+ reps left in the tank';
  if (rpe <= 7) return 'moderate, about 3 reps left';
  if (rpe <= 8) return 'hard, about 2 reps left';
  if (rpe <= 9) return 'very hard, 1 rep left';
  return 'maximum, nothing left';
}

// ─── Rest Timer Pill ─────────────────────────────────────────────────────────

interface RestPillProps {
  seconds: number;
  total: number;
  paused: boolean;
  /** What was just done, e.g. "Set 2 complete · 6 reps · 40kg". */
  doneLabel?: string;
  /** What comes next, e.g. "Get ready for Set 3". */
  nextLabel?: string;
  onSkip: () => void;
  onExtend: () => void;
  onPause: () => void;
  onResume: () => void;
}

/**
 * The rest screen: a floating glass panel over the workout with the
 * countdown ring, pause/resume, +30s and skip. It confirms the set just
 * finished and says what is next, so completion feedback and rest are one
 * moment rather than two.
 */
function RestPill({ seconds, total, paused, doneLabel, nextLabel, onSkip, onExtend, onPause, onResume }: RestPillProps) {
  const pct = Math.max(0, Math.min(1, seconds / Math.max(1, total)));
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  const label = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const R = 62, C = 2 * Math.PI * R;

  return (
    <>
    {/* Dims the workout behind the rest panel so nothing reads through it. */}
    <motion.div aria-hidden initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
      className="fixed inset-0 z-[45] ws-rest-scrim" />
    <motion.div
      initial={{ y: 60 }}
      animate={{ y: 0 }}
      exit={{ y: 400 }}
      transition={{ type: 'spring', stiffness: 380, damping: 34 }}
      className="fixed bottom-24 left-3 right-3 z-50 max-w-lg md:max-w-2xl lg:max-w-4xl mx-auto"
      role="timer" aria-live="polite" aria-label={`Rest ${label}${paused ? ', paused' : ''}`}
    >
      <div className="ws-glass ws-rest rounded-[30px] px-5 pt-4 pb-5">
        {doneLabel && (
          <div className="flex items-center justify-center gap-2 mb-3">
            <span className="w-6 h-6 rounded-full ws-done-dot flex items-center justify-center"><Check className="w-3.5 h-3.5" strokeWidth={3} /></span>
            <p className="text-[13px] font-bold text-white">{doneLabel}</p>
          </div>
        )}
        <div className="flex items-center justify-between gap-3">
          <button onClick={paused ? onResume : onPause} className="ws-icon-btn flex flex-col items-center justify-center gap-0.5 w-16 h-16 rounded-2xl" aria-label={paused ? 'Resume rest' : 'Pause rest'}>
            {paused ? <Play className="w-5 h-5" /> : <Pause className="w-5 h-5" />}
            <span className="text-[10px] font-semibold text-text-secondary">{paused ? 'Resume' : 'Pause'}</span>
          </button>

          <div className="relative w-[148px] h-[148px] flex-shrink-0">
            <svg width={148} height={148} viewBox="0 0 148 148" className="-rotate-90 absolute inset-0">
              <defs>
                <linearGradient id="ws-ring" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="var(--accent-light)" />
                  <stop offset="1" stopColor="var(--accent)" />
                </linearGradient>
              </defs>
              <circle cx={74} cy={74} r={R} fill="none" stroke="rgb(var(--accent-rgb) / 0.14)" strokeWidth={8} />
              <motion.circle
                cx={74} cy={74} r={R} fill="none" stroke="url(#ws-ring)" strokeWidth={8} strokeLinecap="round"
                strokeDasharray={C} animate={{ strokeDashoffset: C * (1 - pct) }} transition={{ duration: 0.6, ease: 'linear' }}
                style={{ filter: 'drop-shadow(0 0 8px rgb(var(--accent-rgb) / 0.6))' }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <p className={`text-[34px] font-black text-white leading-none tabular-nums ${paused ? 'opacity-60' : ''}`}>{label}</p>
              <p className="text-xs font-semibold text-text-secondary mt-1">{paused ? 'Paused' : 'Rest'}</p>
            </div>
          </div>

          <button onClick={onExtend} className="ws-icon-btn flex flex-col items-center justify-center gap-0.5 w-16 h-16 rounded-2xl" aria-label="Add 30 seconds">
            <Plus className="w-5 h-5" />
            <span className="text-[10px] font-semibold text-text-secondary">30s</span>
          </button>
        </div>
        {nextLabel && <p className="text-center text-[13px] text-text-secondary mt-3">{nextLabel}</p>}
        <button onClick={onSkip} className="ws-cta w-full mt-3 h-12 rounded-full font-bold text-[15px] flex items-center justify-center gap-1.5">
          Skip Rest <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </motion.div>
    </>
  );
}

// ─── Cardio Timer Row ────────────────────────────────────────────────────────

interface CardioTimerRowProps {
  setNum: number;
  durationSeconds: number;
  isActive: boolean;
  isPending: boolean;
  isCompleted: boolean;
  isSkipped: boolean;
  onActivate: () => void;
  onComplete: () => void;
  onSkip: () => void;
}

function CardioTimerRow({
  setNum, durationSeconds, isActive, isPending, isCompleted, isSkipped,
  onActivate, onComplete, onSkip,
}: CardioTimerRowProps) {
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const tickRef = useRef<NodeJS.Timeout>();

  useEffect(() => {
    return () => clearInterval(tickRef.current);
  }, []);

  const remaining = Math.max(0, durationSeconds - elapsed);
  const pct = elapsed / durationSeconds;
  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  const label = mins > 0 ? `${mins}:${String(secs).padStart(2, '0')}` : `${secs}s`;
  const circumference = 2 * Math.PI * 22;

  // Anchored to wall-clock time rather than counting interval ticks.
  // Mobile browsers throttle background timers hard (~1/min), so a
  // tick-counter loses almost all elapsed time whenever the user pockets
  // their phone mid-exercise — the timer would simply stop advancing and
  // never expire. Deriving from real timestamps means backgrounding has no
  // effect on the result; the interval below only exists to repaint.
  const anchorRef = useRef<{ startedAt: number; base: number } | null>(null);

  // Get-ready countdown. Pressing play on a fresh timer used to start the
  // clock instantly, so the first seconds of a plank were spent putting the
  // phone down and getting into position. A short 5-4-3-2-1 comes first;
  // resuming a paused timer skips it. Wall-clock anchored like the timer.
  const READY_SECONDS = 5;
  const [ready, setReady] = useState<number | null>(null);
  const readyRef = useRef<NodeJS.Timeout>();
  useEffect(() => () => clearInterval(readyRef.current), []);
  const buzz = (ms: number) => { try { navigator.vibrate?.(ms); } catch { /* not supported */ } };

  function cancelReady() {
    clearInterval(readyRef.current);
    setReady(null);
  }
  function startNow() {
    cancelReady();
    buzz(180);
    beepGo();
    startTimer();
  }
  function startReady() {
    const startedAt = Date.now();
    primeBeep(); // inside the tap, so iOS allows the sound
    let shown = READY_SECONDS;
    setReady(READY_SECONDS);
    buzz(40);
    beepTick();
    readyRef.current = setInterval(() => {
      const left = READY_SECONDS - Math.floor((Date.now() - startedAt) / 1000);
      if (left <= 0) { startNow(); return; }
      if (left !== shown) { shown = left; buzz(40); beepTick(); setReady(left); }
    }, 200);
  }

  function toggle() {
    if (running) {
      clearInterval(tickRef.current);
      anchorRef.current = null;
      setRunning(false);
    } else if (elapsed === 0 && ready === null) {
      startReady();
    } else if (ready === null) {
      startTimer();
    }
  }

  function startTimer() {
    primeBeep();
    {
      anchorRef.current = { startedAt: Date.now(), base: elapsed };
      setRunning(true);
      tickRef.current = setInterval(() => {
        const anchor = anchorRef.current;
        if (!anchor) return;
        const next = anchor.base + Math.floor((Date.now() - anchor.startedAt) / 1000);
        if (next >= durationSeconds) {
          clearInterval(tickRef.current);
          anchorRef.current = null;
          setRunning(false);
          setElapsed(durationSeconds);
          buzz(300);
          beepDone();
        } else {
          setElapsed(next);
        }
      }, 1000);
    }
  }

  function reset() {
    clearInterval(tickRef.current);
    cancelReady();
    setRunning(false);
    setElapsed(0);
  }

  if (isCompleted || isSkipped) {
    return (
      <motion.div
        layout
        initial={{ opacity: 0.6, x: -10 }}
        animate={{ opacity: 1, x: 0 }}
        className={`flex items-center gap-3 px-4 min-h-[56px] py-2.5 rounded-[20px] ws-c-row ${
          isCompleted ? 'ws-row-done' : 'ws-row opacity-50'
        }`}
      >
        <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${
          isCompleted ? 'ws-done-dot' : 'ws-num'
        }`}>
          {isCompleted ? <CheckCircle className="w-4 h-4 text-success" /> : <span className="text-xs text-text-tertiary">{setNum}</span>}
        </div>
        <div className="flex-1">
          <span className="text-sm text-text-secondary">Set {setNum}</span>
        </div>
        {isCompleted && <Timer className="w-4 h-4 text-success" />}
        {isSkipped && <span className="text-xs text-text-tertiary">Skipped</span>}
      </motion.div>
    );
  }

  if (isPending) {
    return (
      <motion.button
        layout
        onClick={onActivate}
        className="w-full flex items-center gap-3 px-4 min-h-[56px] py-2.5 rounded-[20px] ws-c-row ws-row text-left active:scale-[0.99] transition-transform"
      >
        <div className="w-8 h-8 rounded-full ws-num flex items-center justify-center flex-shrink-0">
          <span className="text-sm text-white font-black">{setNum}</span>
        </div>
        <span className="text-sm font-semibold text-text-secondary flex-1">Set {setNum}</span>
        <span className="text-xs text-text-tertiary flex items-center gap-0.5">Tap to activate <ChevronRight className="w-3.5 h-3.5" /></span>
      </motion.button>
    );
  }

  // Active cardio set — compact timer that fits on screen without scrolling
  return (
    <motion.div
      layout
      initial={{ opacity: 0.6, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      className="rounded-[28px] ws-active overflow-hidden"
    >
      {ready !== null && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[200] flex flex-col items-center justify-center bg-background/95 backdrop-blur-md px-6 text-center"
          role="dialog" aria-live="assertive" aria-label={`Get ready, starting in ${ready}`}
        >
          <p className="text-xs font-bold tracking-[0.35em] uppercase text-accent">Get ready</p>
          <p className="text-sm text-text-secondary mt-2">Set {setNum} · {label} · get into position</p>
          <div className="relative my-8 w-56 h-56 flex items-center justify-center">
            <svg width={224} height={224} className="absolute inset-0 -rotate-90">
              <circle cx={112} cy={112} r={100} fill="none" stroke="var(--progress-track)" strokeWidth={8} />
              <motion.circle
                cx={112} cy={112} r={100} fill="none" stroke="var(--accent)" strokeWidth={8} strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 100}
                animate={{ strokeDashoffset: 2 * Math.PI * 100 * (1 - ready / READY_SECONDS) }}
                transition={{ duration: 0.9, ease: 'linear' }}
                style={{ filter: 'drop-shadow(0 0 14px rgb(var(--accent-rgb)/0.55))' }}
              />
            </svg>
            <motion.span
              key={ready}
              initial={{ scale: 1.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 320, damping: 20 }}
              className="text-[120px] leading-none font-black tabular-nums text-foreground"
            >
              {ready}
            </motion.span>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={cancelReady} className="px-5 py-3 rounded-full bg-surface-elevated border border-border text-sm font-semibold text-text-secondary">
              Cancel
            </button>
            <button onClick={startNow} className="px-6 py-3 rounded-full bg-accent text-black text-sm font-bold shadow-glow-sm active:scale-95 transition-all">
              Start now
            </button>
          </div>
        </div>,
        document.body,
      )}
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-accent/15">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: 'linear-gradient(180deg, color-mix(in srgb, var(--accent-deep) 45%, #000), color-mix(in srgb, var(--accent-deep) 45%, #000))', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.1)' }}>
            <span className="text-xl font-black text-accent">{setNum}</span>
          </div>
          <span className="text-sm font-semibold text-foreground">Set {setNum} — Active</span>
        </div>
        <button
          onClick={onSkip}
          className="px-3 h-9 rounded-full text-xs font-semibold ws-chip transition-colors"
        >
          Skip
        </button>
      </div>

      {/* Timer row — horizontal layout keeps height low */}
      <div className="flex items-center gap-4 px-4 py-4">
        {/* Compact circular ring */}
        <div className="relative flex-shrink-0">
          <svg width={72} height={72} className="-rotate-90">
            <circle cx={36} cy={36} r={30} fill="none" stroke="var(--progress-track)" strokeWidth={5} />
            <motion.circle
              cx={36} cy={36} r={30} fill="none"
              stroke="var(--accent)" strokeWidth={5}
              strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 30}
              strokeDashoffset={2 * Math.PI * 30 * pct}
              transition={{ duration: 0.5 }}
            />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            <Timer className="w-3.5 h-3.5 text-accent" />
          </div>
        </div>

        {/* Time display */}
        <div className="flex-1">
          <motion.p
            key={remaining}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 400, damping: 25 }}
            className="text-3xl font-black text-foreground leading-none tabular-nums"
          >
            {label}
          </motion.p>
          <p className="text-xs text-text-tertiary mt-1">
            {running ? 'Running…' : elapsed > 0 ? 'Paused' : 'Tap ▶ to start'}
          </p>
        </div>

        {/* Play/Pause + Reset */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={reset}
            className="w-11 h-11 rounded-full bg-surface-elevated border border-border flex items-center justify-center text-text-secondary hover:text-foreground transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={toggle}
            className="w-12 h-12 rounded-full bg-accent flex items-center justify-center shadow-glow-sm active:scale-95 transition-all"
          >
            {running
              ? <Pause className="w-5 h-5 text-black" />
              : <Play className="w-5 h-5 text-black ml-0.5" />
            }
          </button>
        </div>
      </div>

      {/* Progress bar */}
      <div className="mx-4 h-1.5 ws-track rounded-full overflow-hidden mb-4">
        <motion.div
          className="h-full bg-accent rounded-full"
          animate={{ width: `${pct * 100}%` }}
          transition={{ duration: 0.5 }}
        />
      </div>

      {/* Complete button — always visible */}
      <div className="px-4 pb-4">
        <motion.button
          whileTap={{ scale: 0.97 }}
          onClick={onComplete}
          className="w-full h-14 rounded-full ws-cta font-black text-base flex items-center justify-center gap-2 transition-transform"
        >
          <CheckCircle className="w-5 h-5" />
          Done — Mark Complete
        </motion.button>
      </div>
    </motion.div>
  );
}

// ─── Distance Log Row ────────────────────────────────────────────────────────
// For cardio exercises whose target is a real distance ("5 miles", "3km") —
// e.g. ruck marches and timed runs — rather than a fixed duration. A plain
// countdown timer doesn't fit these (a 5-mile ruck isn't "5 minutes"), so
// this instead runs a count-up stopwatch while the user covers the distance,
// then lets them confirm the actual distance covered (defaults to target,
// editable in case they went short/long) and logs time + auto-computed pace.

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatPace(totalSeconds: number, distance: number): string {
  if (!distance || distance <= 0 || totalSeconds <= 0) return '—';
  const paceSeconds = Math.round(totalSeconds / distance);
  return `${formatClock(paceSeconds)}`;
}

interface DistanceLogRowProps {
  setNum: number;
  targetDistanceValue: number;
  targetDistanceUnit: DistanceUnit;
  isActive: boolean;
  isPending: boolean;
  isCompleted: boolean;
  isSkipped: boolean;
  loggedDistance?: number;
  loggedSeconds?: number;
  onActivate: () => void;
  onComplete: (distanceValue: number, elapsedSeconds: number) => void;
  onSkip: () => void;
}

function DistanceLogRow({
  setNum, targetDistanceValue, targetDistanceUnit, isActive, isPending, isCompleted, isSkipped,
  loggedDistance, loggedSeconds, onActivate, onComplete, onSkip,
}: DistanceLogRowProps) {
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [distanceInput, setDistanceInput] = useState(String(targetDistanceValue));
  const tickRef = useRef<NodeJS.Timeout>();

  useEffect(() => {
    return () => clearInterval(tickRef.current);
  }, []);

  // Wall-clock anchored — see the cardio timer above for the full
  // rationale. This one matters most: `elapsed` here is passed straight to
  // onComplete and SAVED, so a tick-counter didn't just look wrong, it
  // wrote a permanently wrong duration (and therefore pace) into the
  // user's history. A 50-minute ruck with the phone pocketed recorded as
  // roughly a minute.
  const anchorRef = useRef<{ startedAt: number; base: number } | null>(null);

  function currentElapsed() {
    const anchor = anchorRef.current;
    return anchor
      ? anchor.base + Math.floor((Date.now() - anchor.startedAt) / 1000)
      : elapsed;
  }

  function toggle() {
    if (running) {
      const settled = currentElapsed();
      clearInterval(tickRef.current);
      anchorRef.current = null;
      setElapsed(settled);
      setRunning(false);
    } else {
      anchorRef.current = { startedAt: Date.now(), base: elapsed };
      setRunning(true);
      tickRef.current = setInterval(() => setElapsed(currentElapsed()), 1000);
    }
  }

  function handleComplete() {
    // Read straight from the anchor rather than from `elapsed` state — if
    // the tab was backgrounded, the last interval tick may be far behind
    // real time, and this value is what gets persisted.
    const finalElapsed = currentElapsed();
    clearInterval(tickRef.current);
    anchorRef.current = null;
    setElapsed(finalElapsed);
    setRunning(false);
    const distance = parseFloat(distanceInput) || targetDistanceValue;
    onComplete(distance, finalElapsed);
  }

  if (isCompleted || isSkipped) {
    return (
      <motion.div
        layout
        initial={{ opacity: 0.6, x: -10 }}
        animate={{ opacity: 1, x: 0 }}
        className={`flex items-center gap-3 px-4 min-h-[56px] py-2.5 rounded-[20px] ws-c-row ${
          isCompleted ? 'ws-row-done' : 'ws-row opacity-50'
        }`}
      >
        <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${
          isCompleted ? 'ws-done-dot' : 'ws-num'
        }`}>
          {isCompleted ? <CheckCircle className="w-4 h-4 text-success" /> : <span className="text-xs text-text-tertiary">{setNum}</span>}
        </div>
        <div className="flex-1">
          <span className="text-sm text-text-secondary">Set {setNum}</span>
        </div>
        {isCompleted && loggedDistance !== undefined && loggedSeconds !== undefined && (
          <span className="text-xs font-semibold text-success">
            {loggedDistance}{targetDistanceUnit} in {formatClock(loggedSeconds)} · {formatPace(loggedSeconds, loggedDistance)}/{targetDistanceUnit} pace
          </span>
        )}
        {isSkipped && <span className="text-xs text-text-tertiary">Skipped</span>}
      </motion.div>
    );
  }

  if (isPending) {
    return (
      <motion.button
        layout
        onClick={onActivate}
        className="w-full flex items-center gap-3 px-4 min-h-[56px] py-2.5 rounded-[20px] ws-c-row ws-row text-left active:scale-[0.99] transition-transform"
      >
        <div className="w-8 h-8 rounded-full ws-num flex items-center justify-center flex-shrink-0">
          <span className="text-sm text-white font-black">{setNum}</span>
        </div>
        <span className="text-sm font-semibold text-text-secondary flex-1">Set {setNum}</span>
        <span className="text-xs text-text-tertiary flex items-center gap-0.5">Tap to activate <ChevronRight className="w-3.5 h-3.5" /></span>
      </motion.button>
    );
  }

  return (
    <motion.div
      layout
      initial={{ opacity: 0.6, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      className="rounded-[28px] ws-active overflow-hidden"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-accent/15">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: 'linear-gradient(180deg, color-mix(in srgb, var(--accent-deep) 45%, #000), color-mix(in srgb, var(--accent-deep) 45%, #000))', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.1)' }}>
            <span className="text-xl font-black text-accent">{setNum}</span>
          </div>
          <span className="text-sm font-semibold text-foreground">Target: {targetDistanceValue}{targetDistanceUnit}</span>
        </div>
        <button
          onClick={onSkip}
          className="px-3 h-9 rounded-full text-xs font-semibold ws-chip transition-colors"
        >
          Skip
        </button>
      </div>

      <div className="flex items-center gap-4 px-4 py-4">
        <div className="flex-1">
          <motion.p
            key={elapsed}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 400, damping: 25 }}
            className="text-3xl font-black text-foreground leading-none tabular-nums"
          >
            {formatClock(elapsed)}
          </motion.p>
          <p className="text-xs text-text-tertiary mt-1">
            {/* No live pace here — without real distance tracking (GPS)
                mid-run, the only "pace" available while running would be
                elapsed time divided by the TARGET distance, which assumes
                you've already covered the whole thing at every instant.
                That's meaningless, not an estimate — showing nothing is
                more honest than showing a fake number. Real pace is
                calculated once, after the run, from the actual distance
                logged below (see the completed-state pace display above). */}
            {running ? 'Running…' : elapsed > 0 ? 'Paused' : 'Tap ▶ to start your stopwatch'}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={toggle}
            className="w-12 h-12 rounded-full bg-accent flex items-center justify-center shadow-glow-sm active:scale-95 transition-all"
          >
            {running
              ? <Pause className="w-5 h-5 text-black" />
              : <Play className="w-5 h-5 text-black ml-0.5" />
            }
          </button>
        </div>
      </div>

      <div className="px-4 pb-4 flex items-center gap-3">
        <label className="text-xs text-text-secondary flex-shrink-0">Actual distance</label>
        <input
          type="number"
          step="0.1"
          value={distanceInput}
          onChange={(e) => setDistanceInput(e.target.value)}
          className="w-20 bg-surface border border-white/10 rounded-lg px-2 py-1.5 text-sm text-white text-center focus:outline-none focus:border-accent/50"
        />
        <span className="text-xs text-text-tertiary">{targetDistanceUnit}</span>
      </div>

      <div className="px-4 pb-4">
        <motion.button
          whileTap={{ scale: 0.97 }}
          onClick={handleComplete}
          disabled={elapsed === 0}
          className="w-full h-14 rounded-full ws-cta font-black text-base flex items-center justify-center gap-2 disabled:opacity-40"
        >
          <CheckCircle className="w-4 h-4" />
          Done — Log Result
        </motion.button>
      </div>
    </motion.div>
  );
}

// ─── HIIT Interval Timer Row ─────────────────────────────────────────────────
// Cycles work/rest phases for a fixed number of rounds instead of one flat
// countdown — e.g. 30s on / 30s off × 8 rounds. Auto-advances phases and
// haptic-buzzes on every transition; marks complete once all rounds finish.

interface HiitTimerRowProps {
  setNum: number;
  workSeconds: number;
  restSeconds: number;
  rounds: number;
  isActive: boolean;
  isPending: boolean;
  isCompleted: boolean;
  isSkipped: boolean;
  onActivate: () => void;
  onComplete: () => void;
  onSkip: () => void;
}

function HiitTimerRow({
  setNum, workSeconds, restSeconds, rounds, isActive, isPending, isCompleted, isSkipped,
  onActivate, onComplete, onSkip,
}: HiitTimerRowProps) {
  // Timer state lives in a ref, not useState — `tick` is handed to
  // setInterval once per `toggle()` call and keeps running every second
  // after that. If phase/round were plain state, `tick`'s closure would
  // capture whatever their values were at the moment the interval was
  // created and never see later updates (a classic stale-closure bug),
  // which is what made this get stuck re-running the rest phase forever
  // instead of flipping back to work. `renderTick` just forces a re-render
  // so the JSX below (which reads straight from the ref) reflects it.
  const state = useRef({ round: 1, phase: 'work' as 'work' | 'rest', remaining: workSeconds });
  const [, renderTick] = useState(0);
  const [running, setRunning] = useState(false);
  const tickRef = useRef<NodeJS.Timeout>();

  useEffect(() => {
    return () => clearInterval(tickRef.current);
  }, []);

  const { round, phase, remaining } = state.current;
  const phaseTotal = phase === 'work' ? workSeconds : restSeconds;
  const pct = 1 - remaining / phaseTotal;
  const circumference = 2 * Math.PI * 30;

  function vibrate(ms: number | number[]) {
    if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(ms);
  }

  function finish() {
    clearInterval(tickRef.current);
    setRunning(false);
    vibrate([150, 80, 150]);
    onComplete();
  }

  function tick() {
    const s = state.current;
    if (s.remaining > 1) {
      s.remaining -= 1;
      renderTick((n) => n + 1);
      return;
    }
    // Phase boundary — flip work<->rest, or advance/finish rounds
    if (s.phase === 'work') {
      if (restSeconds > 0) {
        vibrate(150);
        s.phase = 'rest';
        s.remaining = restSeconds;
      } else if (s.round >= rounds) {
        s.remaining = 0;
        finish();
      } else {
        vibrate(150);
        s.round += 1;
        s.remaining = workSeconds;
      }
    } else {
      // End of a rest phase
      if (s.round >= rounds) {
        s.remaining = 0;
        finish();
      } else {
        vibrate(150);
        s.round += 1;
        s.phase = 'work';
        s.remaining = workSeconds;
      }
    }
    renderTick((n) => n + 1);
  }

  function toggle() {
    if (running) {
      clearInterval(tickRef.current);
      setRunning(false);
    } else {
      setRunning(true);
      tickRef.current = setInterval(tick, 1000);
    }
  }

  function reset() {
    clearInterval(tickRef.current);
    setRunning(false);
    state.current = { round: 1, phase: 'work', remaining: workSeconds };
    renderTick((n) => n + 1);
  }

  if (isCompleted || isSkipped) {
    return (
      <motion.div
        layout
        initial={{ opacity: 0.6, x: -10 }}
        animate={{ opacity: 1, x: 0 }}
        className={`flex items-center gap-3 px-4 min-h-[56px] py-2.5 rounded-[20px] ws-c-row ${
          isCompleted ? 'ws-row-done' : 'ws-row opacity-50'
        }`}
      >
        <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${
          isCompleted ? 'ws-done-dot' : 'ws-num'
        }`}>
          {isCompleted ? <CheckCircle className="w-4 h-4 text-success" /> : <span className="text-xs text-text-tertiary">{setNum}</span>}
        </div>
        <div className="flex-1">
          <span className="text-sm text-text-secondary">{rounds} rounds — {workSeconds}s on / {restSeconds}s off</span>
        </div>
        {isCompleted && <Timer className="w-4 h-4 text-success" />}
        {isSkipped && <span className="text-xs text-text-tertiary">Skipped</span>}
      </motion.div>
    );
  }

  if (isPending) {
    return (
      <motion.button
        layout
        onClick={onActivate}
        className="w-full flex items-center gap-3 px-4 min-h-[56px] py-2.5 rounded-[20px] ws-c-row ws-row text-left active:scale-[0.99] transition-transform"
      >
        <div className="w-8 h-8 rounded-full ws-num flex items-center justify-center flex-shrink-0">
          <Zap className="w-3.5 h-3.5 text-text-tertiary" />
        </div>
        <span className="text-sm text-text-secondary flex-1">{rounds} rounds — {workSeconds}s on / {restSeconds}s off</span>
        <span className="text-xs text-text-tertiary">tap to activate</span>
      </motion.button>
    );
  }

  return (
    <motion.div
      layout
      initial={{ opacity: 0.6, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      className={`rounded-2xl border ${phase === 'work' ? 'border-accent/40 bg-accent/5' : 'border-blue-400/30 bg-blue-400/5'}`}
    >
      <div className={`flex items-center justify-between px-4 py-3 border-b ${phase === 'work' ? 'border-accent/15' : 'border-blue-400/15'}`}>
        <div className="flex items-center gap-2">
          <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${phase === 'work' ? 'bg-accent/20' : 'bg-blue-400/20'}`}>
            <span className={`text-xs font-black ${phase === 'work' ? 'text-accent' : 'text-blue-400'}`}>{round}/{rounds}</span>
          </div>
          <span className="text-sm font-semibold text-foreground">{phase === 'work' ? 'Work' : 'Rest'}</span>
        </div>
        <button
          onClick={onSkip}
          className="px-3 h-9 rounded-full text-xs font-semibold ws-chip transition-colors"
        >
          Skip
        </button>
      </div>

      <div className="flex items-center gap-4 px-4 py-4">
        <div className="relative flex-shrink-0">
          <svg width={72} height={72} className="-rotate-90">
            <circle cx={36} cy={36} r={30} fill="none" stroke="var(--progress-track)" strokeWidth={5} />
            <motion.circle
              cx={36} cy={36} r={30} fill="none"
              stroke={phase === 'work' ? 'var(--accent)' : '#60A5FA'} strokeWidth={5}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - pct)}
              transition={{ duration: 0.5 }}
            />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            <Timer className={`w-3.5 h-3.5 ${phase === 'work' ? 'text-accent' : 'text-blue-400'}`} />
          </div>
        </div>

        <div className="flex-1">
          <motion.p
            key={remaining}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 400, damping: 25 }}
            className="text-3xl font-black text-foreground leading-none tabular-nums"
          >
            {remaining}s
          </motion.p>
          <p className="text-xs text-text-tertiary mt-1">
            {running ? `Round ${round} of ${rounds}` : 'Tap ▶ to start'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={reset}
            className="w-11 h-11 rounded-full bg-surface-elevated border border-border flex items-center justify-center text-text-secondary hover:text-foreground transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={toggle}
            className="w-12 h-12 rounded-full bg-accent flex items-center justify-center shadow-glow-sm active:scale-95 transition-all"
          >
            {running
              ? <Pause className="w-5 h-5 text-black" />
              : <Play className="w-5 h-5 text-black ml-0.5" />
            }
          </button>
        </div>
      </div>

      <div className="px-4 pb-4">
        <motion.button
          whileTap={{ scale: 0.97 }}
          onClick={onComplete}
          className="w-full h-14 rounded-full ws-cta font-black text-base flex items-center justify-center gap-2 transition-transform"
        >
          <CheckCircle className="w-4 h-4" />
          Done — Mark Complete
        </motion.button>
      </div>
    </motion.div>
  );
}

// ─── Set Row ─────────────────────────────────────────────────────────────────

interface SetRowProps {
  setNum: number;
  state: SetState;
  weightUnit: string;
  onActivate: () => void;
}

function SetRow({ setNum, state, weightUnit, onActivate }: SetRowProps) {
  const isCompleted = state.status === 'completed';
  const isSkipped = state.status === 'skipped';
  const isPending = state.status === 'pending';

  if (isCompleted || isSkipped) {
    return (
      <motion.div
        layout
        initial={{ opacity: 0.6, x: -10 }}
        animate={{ opacity: 1, x: 0 }}
        onClick={isSkipped ? onActivate : undefined}
        className={`flex items-center gap-3 px-4 min-h-[56px] py-2.5 rounded-[20px] ws-c-row ${
          isCompleted
            ? 'ws-row-done'
            : 'ws-row opacity-50 cursor-pointer hover:opacity-75 transition-opacity'
        }`}
      >
        <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
          isCompleted ? 'ws-done-dot' : 'ws-num'
        }`}>
          {isCompleted ? (
            <Check className="w-4 h-4" strokeWidth={3} />
          ) : (
            <span className="text-xs font-bold text-text-tertiary">{setNum}</span>
          )}
        </div>
        <div className="flex-1">
          <span className="text-sm font-semibold text-white">Set {setNum}</span>
          {isCompleted && state.warmup && <span className="ml-2 text-[10px] font-bold uppercase tracking-wide text-text-tertiary">Warm-up</span>}
          {isCompleted && !state.warmup && state.rir !== undefined && <span className="ml-2 text-[10px] font-bold text-text-tertiary">{state.rir >= 4 ? '4+' : state.rir} in reserve</span>}
        </div>
        {isCompleted && (
          <div className="flex items-center gap-1.5 text-sm font-bold text-white tabular-nums">
            <span>{state.weight}<span className="text-text-tertiary font-semibold">{weightUnit}</span></span>
            <span className="text-text-tertiary">×</span>
            <span>{state.reps}<span className="text-text-tertiary font-semibold"> reps</span></span>
          </div>
        )}
        {isSkipped && (
          <span className="text-xs text-text-tertiary">Skipped — tap to undo</span>
        )}
      </motion.div>
    );
  }

  if (isPending) {
    return (
      <motion.button
        layout
        onClick={onActivate}
        className="w-full flex items-center gap-3 px-4 min-h-[56px] py-2.5 rounded-[20px] ws-c-row ws-row text-left active:scale-[0.99] transition-transform"
      >
        <div className="w-8 h-8 rounded-full ws-num flex items-center justify-center flex-shrink-0">
          <span className="text-sm text-white font-black">{setNum}</span>
        </div>
        <span className="text-sm font-semibold text-text-secondary flex-1">Set {setNum}</span>
        <span className="text-xs text-text-tertiary flex items-center gap-0.5">Tap to activate <ChevronRight className="w-3.5 h-3.5" /></span>
      </motion.button>
    );
  }

  // The active set is the logging card itself (SetLogger).
  return (
    <div className="flex items-center gap-3 px-4 min-h-[56px] py-2.5 rounded-[20px] ws-c-row ws-row">
      <div className="w-8 h-8 rounded-full ws-num-active flex items-center justify-center flex-shrink-0"><span className="text-sm font-black">{setNum}</span></div>
      <span className="text-sm font-bold text-white flex-1">Set {setNum}</span>
      <span className="text-xs font-semibold text-accent">Now</span>
    </div>
  );
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function WorkoutSessionPage() {
  return (
    <Suspense fallback={null}>
      <WorkoutSessionPageInner />
    </Suspense>
  );
}


// ── Workout draft persistence ─────────────────────────────────────────────
//
// The in-progress draft (every set logged so far, current exercise, start
// time) used to live in sessionStorage only. sessionStorage is per-tab AND is
// discarded when iOS reclaims a backgrounded PWA — which it does routinely
// mid-workout: a phone call, switching to music, the screen sleeping between
// sets for a few minutes. Nothing reaches Firestore until "Complete Workout",
// so a 40-minute session could vanish with no error and no trace. That is the
// one failure a training app cannot have.
//
// localStorage survives the app being killed. It is also shared across tabs,
// which is what we want here (one draft per program-day, not per tab). The
// existing 4-hour staleness rule on restore still applies, so an abandoned
// draft cannot resurface days later. sessionStorage is kept as a fallback for
// the rare environment that blocks localStorage.
const draftStore = {
  get(key: string): string | null {
    try { const v = localStorage.getItem(key); if (v !== null) return v; } catch { /* blocked */ }
    try { return sessionStorage.getItem(key); } catch { return null; }
  },
  set(key: string, value: string) {
    try { localStorage.setItem(key, value); return; } catch { /* quota/blocked — fall through */ }
    try { sessionStorage.setItem(key, value); } catch { /* ignore */ }
  },
  remove(key: string) {
    try { localStorage.removeItem(key); } catch { /* ignore */ }
    try { sessionStorage.removeItem(key); } catch { /* ignore */ }
  },
};

function WorkoutSessionPageInner() {
  // This screen never scrolls the document (see .ws-page in globals.css), but
  // an iPhone browser scrolls it anyway to lift a focused number box above
  // the keyboard, and does not always put it back when the keyboard closes.
  // Put it back ourselves: when a field loses focus, and when the visible
  // area grows again. Never while it is shrinking, which is the keyboard
  // opening and the browser making room for it.
  useEffect(() => {
    const reset = () => { if (window.scrollY !== 0) window.scrollTo(0, 0); };
    const onFocusOut = () => { window.setTimeout(reset, 60); };
    const vv = window.visualViewport;
    let lastHeight = vv?.height ?? 0;
    const onResize = () => { const h = vv?.height ?? 0; if (h > lastHeight) reset(); lastHeight = h; };
    document.addEventListener('focusout', onFocusOut);
    vv?.addEventListener('resize', onResize);
    return () => { document.removeEventListener('focusout', onFocusOut); vv?.removeEventListener('resize', onResize); };
  }, []);
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, profile, refreshProfile } = useAuth();
  const weightUnit = profile?.weightUnit ?? 'kg';

  const programId = searchParams.get('programId') ?? undefined;
  const dowParam = searchParams.get('dow');
  const dow = dowParam !== null ? parseInt(dowParam) : null;
  // Scan & Go: a single ad-hoc day built from photographed equipment, never
  // tied to a program — the exercise list itself travels via sessionStorage
  // (set by the scan-go results screen) rather than a programId/dow pair.
  const isScanGo = searchParams.get('source') === 'scan-go';
  // Free workout: the member's own list for today, handed over by /training/free.
  const isFree = searchParams.get('source') === 'free';

  // Lighter session the member accepted on a low-readiness day (dashboard
  // watch panel). Only ever set by that explicit choice. Part of the draft
  // key so a full-volume draft and a lighter one never overwrite each other.
  const eased = searchParams.get('ease') === '1' && !isScanGo && !isFree;
  const sessionKey = `workout_session_${isScanGo ? 'scan-go' : isFree ? 'own-list' : (programId ?? 'free')}_${dow ?? 'x'}${eased ? '_ease' : ''}`;

  // Defense-in-depth: the training/[id] detail page already prevents
  // navigating here for a day beyond the trial's day limit, but this route
  // is reachable by URL directly, so the same check has to be re-verified
  // here independently rather than trusting how the user arrived.
  const [dayLimit, setDayLimit] = useState(Infinity);
  useEffect(() => {
    getMembershipConfig()
      .then((cfg) => setDayLimit(getProgramDayLimit(cfg, profile, programId ?? undefined)))
      .catch(() => setDayLimit(Infinity));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.membership?.status, profile?.coaching?.status, profile?.purchasedProgramIds, programId]);
  const lastCompletedDayIndex = profile?.activeProgram?.lastCompletedDayIndex;
  // Never locks a repeat of a day already completed — only new progress
  // past the trial's day limit is gated.
  const isLockedByTrial = !!programId && dow !== null && dow >= dayLimit
    && !(lastCompletedDayIndex !== undefined && dow <= lastCompletedDayIndex);

  const [exStates, setExStates] = useState<ExState[]>([]);
  const [currentExIdx, setCurrentExIdx] = useState(0);
  // Supersets: every index here is an exercise joined to the one after it (see lib/supersets).
  const [links, setLinks] = useState<Set<number>>(new Set());
  const supersetJumpRef = useRef<(() => void) | null>(null);
  const [loadingProgram, setLoadingProgram] = useState(true);

  // Rest timer
  const [restSeconds, setRestSeconds] = useState<number | null>(null);
  const [restTotal, setRestTotal] = useState(90);
  const restRef = useRef<NodeJS.Timeout>();
  // Was previously stashed on `window.__advanceTimer` — a global, not
  // component-scoped, and never cleared on unmount or on quitting mid-rest.
  // A component-scoped ref cleaned up on unmount closes that leak.
  const advanceTimerRef = useRef<NodeJS.Timeout>();
  // Rest clock state kept in refs so pause, resume and +30s all move the
  // same deadline (and the pending move to the next exercise with it).
  const restEndsAtRef = useRef(0);
  const restLeftRef = useRef(0);
  const advanceFnRef = useRef<(() => void) | null>(null);
  const [restPaused, setRestPaused] = useState(false);

  // Modals
  const [quitModal, setQuitModal] = useState(false);
  const [completeModal, setCompleteModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [strengthScore, setStrengthScore] = useState<WorkoutScore | null>(null);
  const [saved, setSaved] = useState(false);
  // Seeded from sessionStorage when resuming an interrupted session (tab
  // closed/reloaded) so the logged duration still reflects when the workout
  // actually started, not when the page happened to reload — otherwise
  // completeWorkout() would silently undercount the real elapsed time.
  const [startTime] = useState(() => {
    try {
      const saved = draftStore.get(sessionKey);
      if (saved) {
        const parsed = JSON.parse(saved) as { startTime?: number; lastActiveAt?: number };
        // A tab can sit open for hours/days without being closed — sessionStorage
        // survives that, but the cached startTime no longer reflects a real
        // in-progress workout at that point. Discard it (and log a fresh start)
        // if the session hasn't been touched in over 4 hours, otherwise a
        // resumed-after-days session could log a multi-hour "duration" and
        // award XP for it (calcWorkoutXP has no cap of its own).
        const STALE_MS = 4 * 60 * 60 * 1000;
        const isStale = typeof parsed.lastActiveAt === 'number' && Date.now() - parsed.lastActiveAt > STALE_MS;
        if (typeof parsed.startTime === 'number' && !isStale) return parsed.startTime;
      }
    } catch { /* ignore */ }
    return Date.now();
  });
  const [workoutResult, setWorkoutResult] = useState<{
    duration: number; xpEarned: number; newPowerLevel: number; newAchievements: string[]; newQuests: string[];
  } | null>(null);

  // The member's lasting swaps for this program (lib/programSwaps), read when
  // the program loads. A change made during the session is applied by swapTo.
  const mySwaps: SwapMap | undefined = programId ? profile?.programSwaps?.[programId] : undefined;
  const swapsRef = useRef(mySwaps);
  swapsRef.current = mySwaps;

  // ── Load program ────────────────────────────────────────────────────────

  useEffect(() => {
    // Check sessionStorage first — instant restore with no network call.
    // This is a full snapshot of exercise state including videoUrl, so if
    // it was cached before the admin attached a demo video to this program,
    // resuming here previously restored it forever without ever refreshing
    // — the fix below still restores progress (sets/reps/currentExIdx)
    // instantly, but doesn't skip the network fetch entirely: it runs in
    // the background and patches in fresh videoUrl/notes/muscleGroup once
    // it lands, without disturbing anything the user already logged.
    let restoredFromCache = false;
    try {
      const saved = draftStore.get(sessionKey);
      if (saved) {
        const { states, exIdx } = JSON.parse(saved) as { states: ExState[]; exIdx: number };
        if (states?.length) {
          setExStates(states);
          setCurrentExIdx(exIdx ?? 0);
          setLoadingProgram(false);
          restoredFromCache = true;
          trackEvent('WorkoutDraftRestored', { programId: programId ?? 'free', dow });
        }
      }
    } catch { /* ignore */ }

    const resolveExercises = async () => {
      let exercises: Exercise[] = DEFAULT_EXERCISES;

      if (isScanGo) {
        let scanGoExercises: Exercise[] | null = null;
        try {
          const raw = sessionStorage.getItem('scan_go_exercises');
          const parsed = raw ? JSON.parse(raw) as Exercise[] : null;
          if (parsed && parsed.length > 0) scanGoExercises = parsed;
        } catch { /* handled below like a missing result */ }

        // Falling back to DEFAULT_EXERCISES here would silently hand
        // someone a generic workout with no equipment match at all under
        // the "Scan & Go" banner — worse than just telling them to rescan,
        // since it looks like a real result. sessionStorage is per-tab, so
        // this is reachable by opening the URL directly, in a new tab, or
        // after it's been cleared.
        if (!scanGoExercises) {
          toast.error('Your scan result is gone — scan again to get a fresh workout.');
          router.replace('/training/scan-go');
          return;
        }
        exercises = scanGoExercises;
      } else if (isFree) {
        let own: Exercise[] | null = null;
        try {
          const parsed = JSON.parse(sessionStorage.getItem('free_workout_exercises') ?? 'null') as Exercise[] | null;
          if (parsed && parsed.length > 0) own = parsed;
        } catch { /* handled below */ }
        if (!own) {
          toast.error('Your exercise list is gone. Pick your exercises again.');
          router.replace('/training/free');
          return;
        }
        exercises = own;
      } else if (programId) {
        // Shared resolver (Firestore-first, seed fallback) — the same one
        // every other program-rendering screen uses, so this session can
        // never disagree with the dashboard/training pages about what
        // today's exercises are. resolveProgram never throws (it degrades
        // to the seed copy internally), so no separate catch path needed.
        const merged = withSwaps(await resolveProgram(programId), swapsRef.current);
        if (merged) {
          if (dow !== null) {
            const dayPlan = getProgramDayForDow(merged, dow);
            exercises = (dayPlan && !dayPlan.isRest && dayPlan.exercises && dayPlan.exercises.length > 0)
              ? dayPlan.exercises as Exercise[]
              : (merged.exercises.length > 0 ? merged.exercises as Exercise[] : DEFAULT_EXERCISES);
          } else {
            exercises = merged.exercises.length > 0 ? merged.exercises as Exercise[] : DEFAULT_EXERCISES;
          }
        } else {
          // Same reasoning as the scan-go branch above: silently substituting
          // DEFAULT_EXERCISES here used to hand someone whose enrolled
          // program was deleted a generic squat/RDL/leg-press workout with
          // no connection to what they signed up for, and its results would
          // still get saved tagged to a programId that no longer exists.
          toast.error('This program is no longer available.');
          router.replace('/training');
          return;
        }
      }

      if (restoredFromCache) {
        const freshById = new Map(exercises.map((e) => [e.id, e]));
        setExStates((prev) => prev.map((s) => {
          const fresh = freshById.get(s.id);
          // An exercise swapped in this session keeps its own clip and has no notes.
          return fresh && fresh.name === s.name ? { ...s, videoUrl: fresh.videoUrl, notes: fresh.notes, muscleGroup: fresh.muscleGroup } : s;
        }));
        return;
      }

      if (eased) {
        exercises = exercises.map((ex) => (isCardioExercise(ex) || ex.isHiit ? ex : { ...ex, sets: easedSets(ex.sets) }));
      }
      setExStates(buildExState(exercises));
      setLinks(detectSupersets(exercises.map((e) => ({ notes: e.notes, timed: isCardioExercise(e) || !!e.isHiit }))));
      setLoadingProgram(false);
    };

    resolveExercises();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: re-run only when these keys change (see the effect above)
  }, [programId, dow, sessionKey, eased]);

  // ── Progressive-overload suggestions ────────────────────────────────────
  // Fetched once per fresh session (skipped on sessionStorage restore, since
  // suggestions were already attached the first time). Purely additive —
  // only fills in `suggestion` on sets still at their default weight of 0,
  // never touches weight/reps a user (or a restored session) has already set.
  const suggestionsFetched = useRef(false);
  const [plansReady, setPlansReady] = useState(false);
  // Watch data (same 15-day window the home screen loads, so it is usually
  // already in memory). The suggestions wait for it, but never longer than
  // two seconds: a slow or failed read must not hold them back.
  const { days: healthDays, loaded: healthLoaded } = useHealthHistory(user?.uid, 15);
  const [healthWaitOver, setHealthWaitOver] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setHealthWaitOver(true), 2000);
    return () => clearTimeout(t);
  }, []);
  const healthSettled = healthLoaded || healthWaitOver;
  const watch = useMemo(() => trainingContext(healthDays), [healthDays]);
  useEffect(() => {
    // Wait for the profile: without it the unit falls back to kg and a
    // member on lbs would get suggestions rounded to kg plates.
    if (!user || !profile || !healthSettled || exStates.length === 0 || suggestionsFetched.current) return;
    suggestionsFetched.current = true;

    const unit = weightUnit === 'lbs' ? 'lbs' : 'kg';

    (async () => {
      const names = Array.from(new Set(
        exStates.filter((ex) => !ex.isCardio && !ex.isHiit).map((ex) => ex.name)
      ));
      // Up to six sessions per exercise: enough to tell a bad day from a
      // stall or a plateau. Each set gets its own line of the plan.
      const entries = await Promise.all(
        names.map(async (name) => [name, await getExerciseHistory(user.uid, name, 6).catch(() => [])] as const)
      );
      const sessionsByName = new Map(entries);

      setExStates((prev) => prev.map((ex) => {
        const sessions = sessionsByName.get(ex.name);
        const sug = sessions ? suggestFromHistory(ex.name, ex.targetReps, sessions, unit, { recovery: eased, step: memberStep(profile?.weightStep, unit), ...watch }) : null;
        if (!sug) return ex;
        return {
          ...ex,
          sets: ex.sets.map((s, si) => (s.weight !== 0 && s.seeded !== 'guess' ? s : {
            ...s,
            suggestion: { ...planFor(sug, si), reason: sug.reason, kind: sug.kind },
          })),
        };
      }));
      setPlansReady(true);
    })();
  }, [user, profile, exStates, weightUnit, eased, healthSettled, watch]);

  // The slider opens on a real weight, not on zero: see startFor.
  useEffect(() => {
    if (!plansReady) return;
    const ex = exStates[currentExIdx];
    if (!ex || ex.isCardio || ex.isHiit || ex.isDistance) return;
    const i = ex.sets.findIndex((s) => s.status === 'active');
    const set = ex.sets[i];
    if (!set || set.seeded === 'set' || (set.weight !== 0 && !set.seeded) || (set.seeded === 'guess' && !set.suggestion)) return;
    const start = startFor(ex.name, ex.sets, i, weightUnit === 'lbs' ? 'lbs' : 'kg');
    setExStates((prev) => prev.map((e, k) => (k !== currentExIdx ? e : {
      ...e, sets: e.sets.map((s, n) => (n !== i ? s : { ...s, weight: start.weight, reps: start.reps ?? s.reps, seeded: start.guess ? 'guess' as const : 'set' as const })),
    })));
  }, [plansReady, exStates, currentExIdx, weightUnit]);

  const startedTrackedRef = useRef(false);
  useEffect(() => {
    if (exStates.length === 0 || startedTrackedRef.current) return;
    startedTrackedRef.current = true;
    trackEvent('WorkoutStarted', { programId: programId ?? 'free', dow, exercises: exStates.length });
  }, [exStates.length, programId, dow]);

  // ── Persist draft (see draftStore above) ─────────────────────────────────

  useEffect(() => {
    if (exStates.length === 0) return;
    try {
      draftStore.set(sessionKey, JSON.stringify({ states: exStates, exIdx: currentExIdx, startTime, lastActiveAt: Date.now() }));
    } catch { /* quota exceeded — ignore */ }
  }, [exStates, currentExIdx, sessionKey, startTime]);

  // ── Keep the screen on, and don't let a thumb-slip end the session ──────
  //
  // Between sets the phone sits on a bench and the screen sleeps; every
  // re-wake is another chance for iOS to have reclaimed the PWA. The Screen
  // Wake Lock API holds the display on while a session is active, and is
  // re-requested on visibilitychange because the browser releases the lock
  // whenever the tab is hidden. Unsupported browsers (Safari < 16.4) just
  // skip it. Separately, the browser back button — and on Android the system
  // back gesture — used to leave the session silently; a history guard turns
  // that into the same quit-confirm the on-screen button gets.
  const hasLoggedSets = exStates.some((ex) => ex.sets.some((st) => st.status === 'completed'));
  useEffect(() => {
    if (exStates.length === 0 || saved) return;
    let lock: { release: () => Promise<void> } | null = null;
    let released = false;
    const acquire = async () => {
      try {
        if (document.visibilityState !== 'visible' || released) return;
        const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
        lock = (await nav.wakeLock?.request('screen')) ?? null;
      } catch { lock = null; }
    };
    acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      released = true;
      document.removeEventListener('visibilitychange', acquire);
      lock?.release().catch(() => {});
    };
  }, [exStates.length, saved]);

  useEffect(() => {
    if (!hasLoggedSets || saved) return;
    // Push a sentinel entry so the first "back" lands on it instead of leaving.
    history.pushState({ workoutGuard: true }, '');
    const onPop = () => {
      // Re-arm, then ask. Quitting from the modal uses router.replace, which
      // does not trip this handler again.
      history.pushState({ workoutGuard: true }, '');
      setQuitModal(true);
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('popstate', onPop);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [hasLoggedSets, saved]);

  // ── Rest timer tick ─────────────────────────────────────────────────────

  const stopRest = useCallback(() => {
    clearInterval(restRef.current);
    setRestSeconds(null);
    setRestPaused(false);
  }, []);

  // One ticker for every rest: counts down to restEndsAtRef.
  const runRestClock = useCallback(() => {
    clearInterval(restRef.current);
    restRef.current = setInterval(() => {
      const remaining = Math.ceil((restEndsAtRef.current - Date.now()) / 1000);
      if (remaining <= 0) {
        clearInterval(restRef.current);
        setRestSeconds(null);
      } else {
        setRestSeconds(remaining);
      }
    }, 1000);
  }, []);

  const startRest = useCallback((seconds: number) => {
    clearInterval(restRef.current);
    setRestTotal(seconds);
    setRestSeconds(seconds);
    setRestPaused(false);
    advanceFnRef.current = null;
    // Countdown derived from a wall-clock deadline rather than by
    // decrementing once per interval tick. A background tab throttles those
    // ticks to roughly one a minute, so a 3-minute rest could sit there
    // effectively frozen — the user comes back to a timer that never
    // expired and has no idea how long they actually rested.
    restEndsAtRef.current = Date.now() + seconds * 1000;
    runRestClock();
  }, [runRestClock]);

  // Pause: freeze the clock and hold the move to the next exercise.
  const pauseRest = useCallback(() => {
    restLeftRef.current = Math.max(0, restEndsAtRef.current - Date.now());
    clearInterval(restRef.current);
    clearTimeout(advanceTimerRef.current);
    setRestPaused(true);
  }, []);
  const resumeRest = useCallback(() => {
    restEndsAtRef.current = Date.now() + restLeftRef.current;
    if (advanceFnRef.current) advanceTimerRef.current = setTimeout(advanceFnRef.current, restLeftRef.current);
    setRestPaused(false);
    runRestClock();
  }, [runRestClock]);
  // +30s moves the real deadline (it used to change only the number on
  // screen, which the next tick put straight back).
  const extendRest = useCallback(() => {
    if (restPaused) restLeftRef.current += 30_000; else restEndsAtRef.current += 30_000;
    setRestSeconds((x) => (x ?? 0) + 30);
    setRestTotal((t) => t + 30);
    if (!restPaused && advanceFnRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = setTimeout(advanceFnRef.current, Math.max(0, restEndsAtRef.current - Date.now()));
    }
  }, [restPaused]);

  useEffect(() => () => { clearInterval(restRef.current); clearTimeout(advanceTimerRef.current); }, []);

  // ── Derived state ───────────────────────────────────────────────────────

  const currentEx = exStates[currentExIdx];

  // Library stills keyed by video URL, for the demo clip's poster. One read
  // per session; the workout's exercises only carry the video URL, the
  // thumbnail lives on the library entry.
  const [posters, setPosters] = useState<Record<string, string>>({});
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuSets, setMenuSets] = useState(false);
  const [formTip, setFormTip] = useState<FormTip | null>(null);
  // The body in the 3D demo: the member's own by default, changed from the menu.
  const [demoSexPick, setDemoSex] = useState<'male' | 'female' | null>(() => {
    try { const v = localStorage.getItem('wf:demoSex'); return v === 'male' || v === 'female' ? v : null; } catch { return null; }
  });
  const demoSex = demoSexPick ?? ((profile?.onboarding?.sex ?? (profile as { sex?: string } | null)?.sex) === 'female' ? 'female' : 'male');
  // The card under the demo keeps the height it has during a set. When the last set is done it holds less,
  // and without this the demo above would grow and the figure would jump up in size behind the rest timer.
  const sheetRef = useRef<HTMLDivElement>(null);
  const sheetHeight = useRef(0);
  useLayoutEffect(() => {
    const el = sheetRef.current; if (!el) return;
    el.style.minHeight = '';
    const ex = exStates[currentExIdx];
    if (ex?.sets.some((s) => s.status === 'active') && el.querySelector('.sl')) sheetHeight.current = el.offsetHeight;
    else if (ex && !ex.isCardio && !ex.isHiit && !ex.isDistance) el.style.minHeight = sheetHeight.current ? `${sheetHeight.current}px` : 'min(56dvh, 500px)';
  });
  // Every demo of the workout is fetched as it opens, this exercise first, so the next one is there at once.
  const demoNames = exStates.map((e) => e.name).join('|');
  useEffect(() => {
    if (demoNames) void fetchAhead([...exStates.slice(currentExIdx), ...exStates.slice(0, currentExIdx)], demoSex); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoNames, demoSex]);
  const [library, setLibrary] = useState<ExerciseVideo[]>([]);
  useEffect(() => {
    let alive = true;
    getExerciseVideos().then((lib) => {
      if (!alive) return;
      const map: Record<string, string> = {};
      for (const v of lib) if (v.videoUrl && v.thumbnailUrl) map[v.videoUrl] = v.thumbnailUrl;
      setPosters(map);
      setLibrary(lib);
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  // An exercise with no demo of its own takes the library's, by name. A
  // program a member built (by hand or with AI) stores names, sets and reps
  // only, so every one of its exercises showed "Form tip" in the session
  // although the library had the clip, and the builder had just shown it.
  // Only fills gaps: a clip set on the program's exercise is never replaced.
  useEffect(() => {
    if (library.length === 0 || exStates.length === 0) return;
    if (!exStates.some((ex) => !ex.videoUrl && !ex.isCardio && !ex.isHiit)) return;
    const find = libraryFinder(library.filter((v) => v.videoUrl));
    let changed = false;
    const next = exStates.map((ex) => {
      if (ex.videoUrl) return ex;
      const hit = find(ex.name);
      if (!hit) return ex;
      changed = true;
      return { ...ex, videoUrl: hit.videoUrl, muscleGroup: ex.muscleGroup || hit.muscleGroups?.[0] };
    });
    if (changed) setExStates(next);
  }, [library, exStates]);

  // ── Swap exercise ───────────────────────────────────────────────────────
  // Machine taken, no kit, something hurts: replace the current exercise
  // for today only. Sets, reps and rest stay; the program is not changed.
  // Only before any set of it is logged, so its history stays clean.
  const [swapOpen, setSwapOpen] = useState(false);
  const [swapCustom, setSwapCustom] = useState('');
  // "Always" is offered inside a program, for exercises a lasting swap can
  // apply to. Free and scanned workouts have no program to keep it in.
  const swapSubject = exStates[currentExIdx];
  const canKeepSwap = !!programId && !!user && !isScanGo && !isFree && !!swapSubject
    && isSwappable({ id: swapSubject.id, name: swapSubject.swappedFrom ?? swapSubject.name, sets: swapSubject.targetSets, reps: swapSubject.targetReps, restSeconds: swapSubject.restSeconds, isCardio: swapSubject.isCardio, isHiit: swapSubject.isHiit });
  // The swap picked in the sheet, waiting for "Just today" or "Always".
  const [swapPick, setSwapPick] = useState<{ name: string; videoUrl?: string } | null>(null);
  const swapTo = async (name: string, videoUrl?: string, always = false) => {
    const clean = name.trim();
    if (!clean) return;
    const idx = currentExIdx;
    const from = exStates[idx]?.name;
    // The program's own exercise, whatever it has been swapped to since.
    const original = exStates[idx]?.swappedFrom ?? from;
    const back = sameExercise(clean, original);
    if (always && user && programId && original) {
      try {
        if (back) await removeProgramSwap(user.uid, programId, original);
        else await saveProgramSwap(user.uid, programId, { from: original, name: clean, videoUrl });
      } catch (err) {
        console.error('[session] saving the swap failed:', err);
        toast.error('Could not save that. Check your connection and try again.');
        return;
      }
    }
    // The program's reps, changed only where the new lift makes them wrong
    // (twelve pull-ups are not twelve pulldowns). Kept so a second swap, or
    // going back, starts from the program again.
    const before = exStates[idx];
    const programReps = before?.programReps ?? before?.targetReps ?? 8;
    const fitted = canKeepSwap && before && original
      ? repsFor({ id: before.id, name: original, sets: before.targetSets, reps: programReps, restSeconds: before.restSeconds }, clean) : programReps;
    const newReps = parseInt(String(back ? programReps : fitted), 10) || before?.targetReps || 8;
    const sided = !back && /each side/i.test(String(fitted));
    setExStates((prev) => prev.map((ex, i) => (i !== idx ? ex : {
      ...ex,
      name: clean,
      videoUrl,
      targetReps: newReps,
      programReps,
      notes: sided ? 'Do every rep on one side, then the other.' : undefined,
      swappedFrom: back ? undefined : original,
      swapSaved: always && !back,
      sets: ex.sets.map((st) => ({ ...st, reps: newReps, suggestion: undefined, ...(st.seeded ? { weight: 0, seeded: undefined } : {}) })),
    })));
    setSwapOpen(false);
    setSwapCustom('');
    setSwapPick(null);
    toast.success(always ? (back ? `${clean} is back in your program` : `${clean} from now on in this program`) : `Swapped to ${clean} for today`);
    // Fresh weight suggestion for the new lift.
    if (!user) return;
    const sessions = await getExerciseHistory(user.uid, clean, 6).catch(() => []);
    const target = exStates[idx];
    const swapUnit = weightUnit === 'lbs' ? 'lbs' : 'kg';
    const sug = target ? suggestFromHistory(clean, newReps, sessions, swapUnit, { recovery: eased, step: memberStep(profile?.weightStep, swapUnit), ...watch }) : null;
    if (!sug) return;
    setExStates((prev) => prev.map((ex, i) => (i !== idx || ex.name !== clean ? ex : {
      ...ex,
      sets: ex.sets.map((st, si) => (st.weight !== 0 && st.seeded !== 'guess' ? st : { ...st, suggestion: { ...planFor(sug, si), reason: sug.reason, kind: sug.kind } })),
    })));
  };

  const pickSwap = (name: string, videoUrl?: string) => {
    if (canKeepSwap) setSwapPick({ name, videoUrl }); else void swapTo(name, videoUrl);
  };

  // ── Answers from onboarding ─────────────────────────────────────────────
  // Areas the member asked us to protect: an exercise that loads one is
  // marked and a swap is offered. Never swapped for them (lib/sessionFit).
  const avoid = cleanAreas(profile?.avoidAreas);
  const flagged = exStates[currentExIdx] ? flaggedAreas(exStates[currentExIdx], avoid) : [];
  const flaggedText = flagged.map((a) => areaLabel(a).toLowerCase()).join(' and ');
  // Like-for-like swaps for the current exercise; when it is flagged, only
  // the ones that do not load the same area.
  // The coach-picked lifts with a demo come first (lib/programSwaps), then
  // the wider list. Never one that is already in today's session.
  const inSession = new Set(exStates.map((e) => exerciseKey(e.name)));
  const swapName = swapSubject?.swappedFrom ?? swapSubject?.name ?? '';
  const swapList = !swapSubject ? [] : [
    ...videoSwaps({ id: swapSubject.id, name: swapName, sets: swapSubject.targetSets, reps: swapSubject.programReps ?? swapSubject.targetReps, restSeconds: swapSubject.restSeconds, isCardio: swapSubject.isCardio, isHiit: swapSubject.isHiit }, library, { equipment: profile?.equipment, max: 8 })
      .map((o) => ({ name: o.name, videoUrl: o.videoUrl as string | undefined, note: 'Same muscles' })),
    ...swapOptions({ name: swapName, muscleGroup: swapSubject.muscleGroup }, library, flagged.length ? 16 : 8, profile?.equipment),
  ]
    .filter((o, i, all) => all.findIndex((x) => exerciseKey(x.name) === exerciseKey(o.name) || (!!o.videoUrl && x.videoUrl === o.videoUrl) || sameWords(x.name, o.name)) === i)
    .filter((o) => !inSession.has(exerciseKey(o.name)) && !sameExercise(o.name, swapName))
    .filter((o) => !flagged.length || flaggedAreas({ name: o.name }, flagged).length === 0)
    .slice(0, 8);

  // How long they said they can train. When today's session runs well past
  // it, a shorter version is offered once: the main lifts stay, the last
  // accessories go. Exercises already started always stay.
  const minutesLimit = isSessionMinutes(profile?.sessionMinutes) ? profile.sessionMinutes : null;
  // The live exercises in the shape the estimate reads (a distance target is written as "5 miles").
  const timed = exStates.map((e) => ({
    targetSets: e.targetSets, restSeconds: e.restSeconds,
    reps: e.isDistance ? `${e.targetDistanceValue} ${e.targetDistanceUnit}` : e.targetReps,
    isCardio: e.isCardio, cardioDurationSeconds: e.cardioDurationSeconds,
    isHiit: e.isHiit, hiitWorkSeconds: e.hiitWorkSeconds, hiitRestSeconds: e.hiitRestSeconds, hiitRounds: e.hiitRounds,
  }));
  const sessionEstimate = estimateSessionMinutes(timed);
  const startedThrough = exStates.reduce((n, e, i) => (e.sets.some((st) => st.status === 'completed' || st.status === 'skipped') ? i + 1 : n), 0);
  const shortKeep = minutesLimit ? shortSessionKeep(timed, minutesLimit, Math.max(startedThrough, currentExIdx + 1)) : exStates.length;
  const [shortDismissed, setShortDismissed] = useState(false);
  const offerShort = !!minutesLimit && !shortDismissed && startedThrough === 0 && currentExIdx === 0
    && sessionEstimate > minutesLimit + SESSION_SLACK_MINUTES && shortKeep < exStates.length;
  const takeShortSession = () => {
    const dropped = exStates.slice(shortKeep).map((e) => e.name);
    setExStates((prev) => prev.slice(0, shortKeep));
    setShortDismissed(true);
    toast.success(`Short session: ${shortKeep} exercises. Left out today: ${dropped.join(', ')}`);
  };

  const totalSets = exStates.reduce((s, e) => s + e.targetSets, 0);
  const completedSets = exStates.reduce(
    (s, e) => s + e.sets.filter((st) => st.status === 'completed').length,
    0,
  );
  const allExercisesDone = exStates.length > 0 && exStates.every((e) =>
    e.sets.every((s) => s.status === 'completed' || s.status === 'skipped'),
  );

  // ── Mutators ────────────────────────────────────────────────────────────

  const updateSet = useCallback(
    (exIdx: number, setIdx: number, patch: Partial<SetState>) => {
      setExStates((prev) => {
        const next = [...prev];
        const ex = { ...next[exIdx], sets: [...next[exIdx].sets] };
        ex.sets[setIdx] = { ...ex.sets[setIdx], ...patch };
        next[exIdx] = ex;
        return next;
      });
    },
    [],
  );

  const activateSet = useCallback(
    (exIdx: number, setIdx: number) => {
      setExStates((prev) => {
        const next = [...prev];
        const ex = { ...next[exIdx], sets: next[exIdx].sets.map((s, i) => {
          // Allow activating pending OR skipped sets
          if (i === setIdx && (s.status === 'pending' || s.status === 'skipped')) return { ...s, status: 'active' as SetStatus };
          // Demote any currently-active set back to pending when unskipping
          if (s.status === 'active') return { ...s, status: 'pending' as SetStatus };
          return s;
        })};
        next[exIdx] = ex;
        return next;
      });
    },
    [],
  );

  // completeSet's "is the exercise/workout done" branch reads exStates from
  // the render closure rather than the just-computed next state — a very
  // fast double-tap on the same set (before React re-renders) could
  // otherwise invoke this twice against the same stale exStates, running
  // the advance/rest/complete-modal branch twice in one tick. Guarding on
  // the exact (exIdx, setIdx) pair (not a single shared flag) so a
  // legitimate rapid tap on a genuinely different set right after isn't
  // blocked by this.
  const completingSetRef = useRef<string | null>(null);
  // The exercise whose last set was logged a moment ago. Its card stays as it was behind the rest timer and
  // the finish box; without this the list of done sets shows there for an instant.
  const [heldEx, setHeldEx] = useState<number | null>(null);
  useEffect(() => { setHeldEx(null); }, [currentExIdx]);
  const completeSet = useCallback(
    (exIdx: number, setIdx: number) => {
      const key = `${exIdx}:${setIdx}`;
      if (completingSetRef.current === key) return;
      completingSetRef.current = key;
      setTimeout(() => { if (completingSetRef.current === key) completingSetRef.current = null; }, 500);

      stopRest();
      supersetJumpRef.current = null;
      setHeldEx(exIdx);

      setExStates((prev) => {
        const next = [...prev];
        const ex = { ...next[exIdx], sets: [...next[exIdx].sets] };
        // Mark this set completed
        ex.sets[setIdx] = { ...ex.sets[setIdx], status: 'completed' };

        // Find next pending set in this exercise
        const nextSetIdx = ex.sets.findIndex((s, i) => i > setIdx && s.status === 'pending');
        if (nextSetIdx !== -1) {
          ex.sets[nextSetIdx] = { ...ex.sets[nextSetIdx], status: 'active' };
        }

        next[exIdx] = ex;
        return next;
      });

      // Determine if all sets in this exercise are done
      const ex = exStates[exIdx];
      const allDone = ex.sets.every((s, i) =>
        i === setIdx ? true : s.status === 'completed' || s.status === 'skipped',
      );

      const advanceToNext = () => {
        setCurrentExIdx(exIdx + 1);
        setExStates((prev) => {
          const next = [...prev];
          const nextEx = { ...next[exIdx + 1], sets: [...next[exIdx + 1].sets] };
          if (nextEx.sets[0].status === 'pending') {
            nextEx.sets[0] = { ...nextEx.sets[0], status: 'active' };
          }
          next[exIdx + 1] = nextEx;
          return next;
        });
      };

      // In a superset the order is one set of each exercise, then the rest.
      const range = supersetRange(links, exIdx, exStates.length);
      if (range[1] > range[0] && !ex.isCardio && !ex.isHiit) {
        const setsLeft = (j: number) => exStates[j].sets.some((s, i) => !(j === exIdx && i === setIdx) && s.status !== 'completed' && s.status !== 'skipped');
        const goTo = (j: number) => {
          supersetJumpRef.current = null; advanceFnRef.current = null;
          setCurrentExIdx(j);
          setExStates((prev) => {
            if (!prev[j] || prev[j].sets.some((s) => s.status === 'active')) return prev;
            const k = prev[j].sets.findIndex((s) => s.status === 'pending'); if (k < 0) return prev;
            const next = [...prev]; const e = { ...next[j], sets: [...next[j].sets] };
            e.sets[k] = { ...e.sets[k], status: 'active' }; next[j] = e; return next;
          });
        };
        const afterRest = (j: number) => {
          const rest = exStates[range[1]].restSeconds;
          const jump = () => goTo(j);
          startRest(rest); advanceFnRef.current = jump; supersetJumpRef.current = jump;
          advanceTimerRef.current = setTimeout(jump, rest * 1000);
        };
        const step = supersetStep(range, exIdx, setsLeft);
        if (step.kind === 'next') { setTimeout(() => goTo(step.to), 450); return; }   // straight on, no rest
        if (step.kind === 'round') { afterRest(step.to); return; }
        if (range[1] === exStates.length - 1) { setTimeout(() => setCompleteModal(true), 900); return; }
        afterRest(range[1] + 1); return;
      }

      if (allDone) {
        const isLastEx = exIdx === exStates.length - 1;
        if (ex.isCardio) {
          // Finished the whole exercise (last rep done) — no rest screen
          // before moving on to a DIFFERENT exercise. Rest BETWEEN reps of
          // this same exercise is handled separately below and no longer
          // shares this condition (see comment there).
          setTimeout(() => {
            if (isLastEx) {
              setCompleteModal(true);
            } else {
              advanceToNext();
            }
          }, 1200);
        } else if (isLastEx) {
          // Last set of the workout: no rest to take, go to the finish.
          setTimeout(() => setCompleteModal(true), 900);
        } else {
          startRest(ex.restSeconds);
          advanceFnRef.current = advanceToNext;
          advanceTimerRef.current = setTimeout(advanceToNext, ex.restSeconds * 1000);
        }
      } else if (!ex.isHiit) {
        // Rest between reps/sets of the same exercise — this covers plain
        // strength sets AND multi-rep cardio (interval repeats like "8x400m"
        // or "5x2min bike"). Only HIIT is excluded: its work/rest rounds are
        // handled internally by HiitTimerRow, so a separate rest screen here
        // would double up. This used to key off `!ex.isCardio`, which also
        // caught isDistance exercises (they're isCardio too) — meaning every
        // distance interval ran back-to-back with zero rest between reps,
        // defeating the entire point of interval training.
        startRest(ex.restSeconds);
      }
    },
    [exStates, links, startRest, stopRest],
  );

  const skipRest = useCallback(() => {
    stopRest();
    clearTimeout(advanceTimerRef.current);
    advanceFnRef.current = null;
    // In a superset, skipping the rest goes where the rest was heading.
    const jump = supersetJumpRef.current;
    if (jump) { supersetJumpRef.current = null; jump(); return; }
    // If all sets in current exercise done, advance to next
    if (currentEx) {
      const allDone = currentEx.sets.every((s) =>
        s.status === 'completed' || s.status === 'skipped',
      );
      if (allDone && currentExIdx < exStates.length - 1) {
        setCurrentExIdx((i) => i + 1);
        setExStates((prev) => {
          const next = [...prev];
          const nextEx = { ...next[currentExIdx + 1], sets: [...next[currentExIdx + 1].sets] };
          if (nextEx.sets[0].status === 'pending') {
            nextEx.sets[0] = { ...nextEx.sets[0], status: 'active' };
          }
          next[currentExIdx + 1] = nextEx;
          return next;
        });
      }
    }
  }, [currentEx, currentExIdx, exStates.length, stopRest]);

  const skipSet = useCallback(
    (exIdx: number, setIdx: number) => {
      stopRest();
      clearTimeout(advanceTimerRef.current);
      supersetJumpRef.current = null;

      setExStates((prev) => {
        const next = [...prev];
        const ex = { ...next[exIdx], sets: [...next[exIdx].sets] };
        ex.sets[setIdx] = { ...ex.sets[setIdx], status: 'skipped' };
        const nextSetIdx = ex.sets.findIndex((s, i) => i > setIdx && s.status === 'pending');
        if (nextSetIdx !== -1) {
          ex.sets[nextSetIdx] = { ...ex.sets[nextSetIdx], status: 'active' };
        }
        next[exIdx] = ex;
        return next;
      });

      // Skipping the last remaining set of an exercise (e.g. the single HIIT
      // block, or the last set of the last exercise) needs the same
      // advance-to-next / finish-workout handling completeSet does — without
      // this, the session just sits there with nothing left to interact
      // with, since the auto-advance in completeSet never fires on a skip.
      const ex = exStates[exIdx];
      const allDone = ex.sets.every((s, i) => (i === setIdx ? true : s.status === 'completed' || s.status === 'skipped'));
      if (allDone) {
        const isLastEx = exIdx === exStates.length - 1;
        if (isLastEx) {
          setCompleteModal(true);
        } else {
          setCurrentExIdx(exIdx + 1);
          setExStates((prev) => {
            const next = [...prev];
            const nextEx = { ...next[exIdx + 1], sets: [...next[exIdx + 1].sets] };
            if (nextEx.sets[0].status === 'pending') {
              nextEx.sets[0] = { ...nextEx.sets[0], status: 'active' };
            }
            next[exIdx + 1] = nextEx;
            return next;
          });
        }
      }
    },
    [exStates, stopRest],
  );

  // ── Save workout ────────────────────────────────────────────────────────

  const saveWorkout = async () => {
    if (!user) return;
    // The button only disables after React re-renders; a second tap in that
    // gap ran completeWorkout twice — two WORKOUT_COMPLETED events, double
    // XP, and a streak bump for a workout that happened once.
    if (saving) return;
    setSaving(true);
    try {
      // Hard cap as defense in depth on top of the staleness check above —
      // no legitimate single workout runs past 5 hours, and calcWorkoutXP
      // scales linearly off this with no cap of its own.
      const duration = Math.min(Math.round((Date.now() - startTime) / 60000) || 1, 300);
      const logs = exStates.map((ex) => ({
        name: ex.name,
        sets: ex.sets.map((s) => ({
          weight: s.weight,
          reps: s.reps,
          completed: s.status === 'completed',
          // No warm-up switch on the set card: the rating engine treats sets
          // under 60% of the day's heaviest as warm-ups on its own.
          ...(s.warmup ? { warmup: true } : {}),
          ...(s.rir !== undefined && !s.warmup ? { rir: s.rir } : {}),
          ...(ex.isDistance && s.distanceValue !== undefined ? {
            distanceValue: s.distanceValue,
            distanceUnit: ex.targetDistanceUnit,
            elapsedSeconds: s.elapsedSeconds ?? 0,
          } : {}),
        })),
      }));
      const unit = weightUnit === 'lbs' ? 'lbs' : 'kg';
      const eventId = newWorkoutEventId();
      const queued = { eventId, uid: user.uid, logs, duration, programId, dayIndex: dow ?? undefined, unit, finishedAt: Date.now() } as const;
      // Saved on the phone first, shown as saved at once, uploaded in the
      // background. The outbox copy means nothing is lost if the upload is
      // slow, fails for lack of signal, or the app is closed: the outbox
      // flusher sends it later. The fixed eventId makes a double upload
      // (background + flusher) count once: the event doc is written by id,
      // XP is guarded by lastXpEventId, program days by dayIndex.
      queueWorkout(queued);
      // Strength ranks: the server rates the ranked lifts. Independent of the
      // upload below, and safe to repeat (the outbox flusher calls it again).
      scoreWorkoutRemote(eventId, logs, unit, queued.finishedAt).then(setStrengthScore).catch(() => {});
      draftStore.remove(sessionKey);
      const doneSets = logs.reduce((n, l) => n + l.sets.filter((x) => x.completed).length, 0);
      const liftedRaw = logs.reduce((n, l) => n + l.sets.filter((x) => x.completed).reduce((m, x) => m + x.weight * x.reps, 0), 0);
      const xpEarned = calcWorkoutXP(duration, doneSets, unit === 'lbs' ? lbsToKg(liftedRaw) : liftedRaw);
      trackEvent('WorkoutCompleted', { programId: programId ?? 'free', dow, duration, sets: doneSets });
      bumpWeekCount(user.uid); // Home's "done this week" counts it at once
      // Apple Health: active energy for the session over its real time span, from the member's own
      // body weight (lib/workoutEnergy). No weight on record means nothing is written.
      const healthKcal = activeWorkoutKcal(duration, profile?.currentWeightKg);
      if (healthKcal) saveWorkoutEnergyToHealth(healthKcal, queued.finishedAt - duration * 60000, queued.finishedAt).catch(() => {});
      setSaved(true);
      setWorkoutResult({ duration, xpEarned, newAchievements: [], newPowerLevel: xpToPowerLevel((profile?.xp ?? 0) + xpEarned), newQuests: [] });
      const total = (profile?.statsCache?.totalWorkouts ?? profile?.stats?.totalWorkouts ?? 0) + 1;
      setTimeout(() => { maybeAskForReview(total).catch(() => {}); }, 2500);
      // Background upload. New achievements / quests arrive with it.
      completeWorkout(user.uid, logs, duration, programId, dow ?? undefined, unit, { eventId, weightKg: profile?.currentWeightKg ?? null })
        .then((result) => {
          dequeueWorkout(eventId);
          const unlocked = [...result.newAchievements, ...result.newQuests].length;
          if (unlocked) {
            setWorkoutResult((r) => r ? { ...r, newAchievements: result.newAchievements, newQuests: result.newQuests, newPowerLevel: result.newPowerLevel || r.newPowerLevel } : r);
            toast.success(`🏆 ${unlocked} new ${unlocked === 1 ? 'unlock' : 'unlocks'}!`);
          }
        })
        .catch((err) => {
          // Offline or slow: it stays queued and the flusher retries. Anything
          // else is logged; the queued copy is still retried once more later.
          if (!isOfflineError(err)) console.error('[session] background save failed', err);
        });
    } catch (err: unknown) {
      const e = err as Error & { code?: string };
      toast.error(`Failed to save: ${e?.message || String(err)}`, { duration: 8000 });
      setSaving(false);
    }
  };

  // ── Render ──────────────────────────────────────────────────────────────

  if (isLockedByTrial) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 text-center">
        <div className="w-16 h-16 rounded-2xl bg-accent-muted flex items-center justify-center mx-auto mb-4">
          <Lock className="w-8 h-8 text-accent" />
        </div>
        <h1 className="text-xl font-black text-white mb-2">{dayLimit === 0 ? 'Members only' : 'Free Trial Limit Reached'}</h1>
        <p className="text-text-secondary text-sm max-w-xs mb-6">
          {dayLimit === 0 ? 'Start your membership to train this program.' : `Your trial covers the first ${dayLimit} days of this program. Subscribe to keep training from here.`}
        </p>
        <Button onClick={() => router.push(nativeBillingBlocked() ? '/membership' : '/profile')}>
          <Crown className="w-4 h-4" /> {nativeBillingBlocked() ? 'Membership info' : 'View Plans'}
        </Button>
        <button onClick={() => router.back()} className="text-xs text-text-tertiary hover:text-white mt-4">
          Go back
        </button>
      </div>
    );
  }

  if (loadingProgram) {
    return (
      <div className="min-h-screen flex flex-col px-4 py-8 gap-4 items-center justify-center">
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 1.5, repeat: Infinity, ease: 'linear' }}
        >
          <Dumbbell className="w-8 h-8 text-accent" />
        </motion.div>
        <p className="text-text-secondary text-sm">Loading workout…</p>
      </div>
    );
  }

  if (!currentEx) return null;

  // Rest panel copy: the set just finished and what comes next.
  const lastDoneIdx = currentEx ? currentEx.sets.map((st) => st.status).lastIndexOf('completed') : -1;
  const lastDone = lastDoneIdx >= 0 ? currentEx.sets[lastDoneIdx] : undefined;
  const restDoneLabel = lastDone
    ? `Set ${lastDoneIdx + 1} complete${currentEx.isCardio || currentEx.isHiit ? '' : ` · ${lastDone.reps} reps · ${lastDone.weight}${weightUnit}`}`
    : undefined;
  const nextPendingIdx = currentEx ? currentEx.sets.findIndex((st) => st.status === 'pending' || st.status === 'active') : -1;
  // Supersets: which exercises are joined to this one, and whether the next can be joined.
  const ssRange = supersetRange(links, currentExIdx, exStates.length);
  const inSuperset = ssRange[1] > ssRange[0];
  const nextEx = exStates[currentExIdx + 1];
  const canLinkNext = !!nextEx && !currentEx.isCardio && !currentEx.isHiit && !nextEx.isCardio && !nextEx.isHiit;
  const restNextLabel = inSuperset && restSeconds !== null
    ? 'Superset round done. Rest, then the next round.'
    : nextPendingIdx >= 0
    ? `Get ready for Set ${nextPendingIdx + 1}`
    : exStates[currentExIdx + 1] ? `Up next: ${exStates[currentExIdx + 1].name}` : 'Last set done. Great work.';

  // The logging card is for lifting; timed, distance and HIIT work keep their own rows.
  const lifting = !currentEx.isCardio && !currentEx.isHiit && !currentEx.isDistance;
  const activeIdx = currentEx.sets.findIndex((st) => st.status === 'active');
  const active = lifting && activeIdx >= 0 ? currentEx.sets[activeIdx] : undefined;
  const lastLogged = currentEx.sets.reduce((last, st, i) => (st.status === 'completed' ? i : last), -1);
  const held = lifting && !active && heldEx === currentExIdx && lastLogged >= 0 ? currentEx.sets[lastLogged] : undefined;
  const shown = active ?? held;
  const shownIdx = active ? activeIdx : lastLogged;
  const setPos = activeIdx >= 0 ? activeIdx + 1 : Math.min(currentEx.sets.length, currentEx.sets.filter((st) => st.status === 'completed').length + 1);
  const subtitle = [
    `Set ${setPos} of ${currentEx.sets.length}`,
    currentEx.isHiit ? `${currentEx.hiitRounds} rounds, ${currentEx.hiitWorkSeconds}s on, ${currentEx.hiitRestSeconds}s off`
      : currentEx.isDistance ? `Target: ${currentEx.targetDistanceValue}${currentEx.targetDistanceUnit}`
      : currentEx.isCardio ? `Target: ${Math.floor(currentEx.cardioDurationSeconds / 60)}:${String(currentEx.cardioDurationSeconds % 60).padStart(2, '0')}`
      : `Target: ${currentEx.targetReps} reps`,
    ...(!currentEx.isHiit && currentEx.restSeconds > 0 ? [`${currentEx.restSeconds}s rest`] : []),
  ].join(' • ');
  const canSwapNow = !currentEx.isCardio && !currentEx.isHiit && !currentEx.sets.some((st) => st.status === 'completed');
  const closeMenu = (then: () => void) => () => { setMenuOpen(false); then(); };
  const setRows = (
    <div className="space-y-2">
                {currentEx.sets.map((setState, si) => (
                  currentEx.isHiit ? (
                    <HiitTimerRow
                      key={si}
                      setNum={si + 1}
                      workSeconds={currentEx.hiitWorkSeconds}
                      restSeconds={currentEx.hiitRestSeconds}
                      rounds={currentEx.hiitRounds}
                      isActive={setState.status === 'active'}
                      isPending={setState.status === 'pending'}
                      isCompleted={setState.status === 'completed'}
                      isSkipped={setState.status === 'skipped'}
                      onActivate={() => activateSet(currentExIdx, si)}
                      onComplete={() => completeSet(currentExIdx, si)}
                      onSkip={() => skipSet(currentExIdx, si)}
                    />
                  ) : currentEx.isDistance ? (
                    <DistanceLogRow
                      key={si}
                      setNum={si + 1}
                      targetDistanceValue={currentEx.targetDistanceValue}
                      targetDistanceUnit={currentEx.targetDistanceUnit}
                      isActive={setState.status === 'active'}
                      isPending={setState.status === 'pending'}
                      isCompleted={setState.status === 'completed'}
                      isSkipped={setState.status === 'skipped'}
                      loggedDistance={setState.distanceValue}
                      loggedSeconds={setState.elapsedSeconds}
                      onActivate={() => activateSet(currentExIdx, si)}
                      onComplete={(distanceValue, elapsedSeconds) => {
                        updateSet(currentExIdx, si, { distanceValue, elapsedSeconds });
                        completeSet(currentExIdx, si);
                      }}
                      onSkip={() => skipSet(currentExIdx, si)}
                    />
                  ) : currentEx.isCardio ? (
                    <CardioTimerRow
                      key={si}
                      setNum={si + 1}
                      durationSeconds={currentEx.cardioDurationSeconds}
                      isActive={setState.status === 'active'}
                      isPending={setState.status === 'pending'}
                      isCompleted={setState.status === 'completed'}
                      isSkipped={setState.status === 'skipped'}
                      onActivate={() => activateSet(currentExIdx, si)}
                      onComplete={() => completeSet(currentExIdx, si)}
                      onSkip={() => skipSet(currentExIdx, si)}
                    />
                  ) : (
                    <SetRow
                      key={si}
                      setNum={si + 1}
                      state={setState}
                      weightUnit={weightUnit}
                      onActivate={() => { activateSet(currentExIdx, si); setMenuOpen(false); }}
                    />
                  )
                ))}
    </div>
  );

  return (
    <div className="ws-page sl-page">
      <header className="sl-top">
        <button type="button" className="sl-icon" onClick={() => setQuitModal(true)} aria-label="Quit workout"><X /></button>
        <div>
          <h1>{currentEx.name}</h1>
          <p>{subtitle}</p>
        </div>
        <button type="button" className="sl-icon" onClick={() => { setMenuSets(false); setMenuOpen(true); }} aria-label="Workout options" aria-haspopup="dialog"><MoreHorizontal /></button>
      </header>
      <div className="sl-prog" role="progressbar" aria-valuemin={0} aria-valuemax={totalSets} aria-valuenow={completedSets} aria-label="Workout progress">
        <i style={{ width: `${totalSets ? (completedSets / totalSets) * 100 : 0}%` }} />
      </div>

      <ExerciseHero
        key={currentEx.name}
        name={currentEx.name}
        sex={demoSex}
        onTip={setFormTip}
        videoUrl={currentEx.videoUrl}
        poster={currentEx.videoUrl ? posters[currentEx.videoUrl] : undefined}
        tip={currentEx.notes}
        onSex={(next) => { setDemoSex(next); try { localStorage.setItem('wf:demoSex', next); } catch { /* blocked */ } }}
      />

      <div ref={sheetRef} className="sl-sheet">
            {offerShort && minutesLimit && (
              <div data-testid="short-offer" className="mb-2 rounded-2xl border border-white/10 px-3.5 py-3 flex items-center gap-3" style={{ backgroundColor: 'var(--surface-elevated)' }}>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-white">About {sessionEstimate} minutes today</p>
                  <p className="text-[11px] text-text-secondary mt-0.5">Only have {minutesLimit}? Keep the first {shortKeep} exercises and leave the last {exStates.length - shortKeep} for another day.</p>
                </div>
                <div className="flex flex-col gap-1.5 flex-shrink-0">
                  <Button size="sm" onClick={takeShortSession}>Short session</Button>
                  <button type="button" onClick={() => setShortDismissed(true)} className="text-[11px] font-semibold text-text-tertiary hover:text-white">Full session</button>
                </div>
              </div>
            )}
        {eased && <p className="text-xs font-semibold text-accent mb-2">Lighter session, fewer sets</p>}
              {/* Superset: one set of each exercise back to back, rest after the last. */}
              {inSuperset && (
                <div data-testid="superset-bar" className="mb-2 rounded-xl border border-accent/40 bg-accent/10 px-3 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-accent">Superset · {currentExIdx - ssRange[0] + 1} of {ssRange[1] - ssRange[0] + 1}</p>
                  <p className="text-xs text-white leading-snug mt-0.5">{exStates.slice(ssRange[0], ssRange[1] + 1).map((e) => e.name).join(' + ')}</p>
                  <p className="text-[11px] text-text-secondary mt-0.5">One set of each, back to back. You rest after {exStates[ssRange[1]].name}.</p>
                </div>
              )}
              {/* An area they asked us to protect. Marked, with a swap offered;
                  the choice stays theirs. */}
              {flagged.length > 0 && (
                <div data-testid="area-flag" className="mb-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2.5 flex items-center gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0" />
                  <p className="flex-1 min-w-0 text-xs text-white leading-snug">
                    This loads your {flaggedText}, which you asked us to protect.
                  </p>
                  {!currentEx.sets.some((st) => st.status === 'completed') && (
                    <button type="button" onClick={() => setSwapOpen(true)} className="flex-shrink-0 rounded-lg bg-amber-400 text-[11px] font-bold px-2.5 py-1.5" style={{ color: '#000' }}>See swaps</button>
                  )}
                </div>
              )}

        {currentEx.swappedFrom && (
          <p className="text-xs text-text-secondary mb-2">{currentEx.swapSaved ? `Your swap. The program has ${currentEx.swappedFrom}.` : `Swapped from ${currentEx.swappedFrom} for today`}</p>
        )}
        {shown ? (
          <SetLogger
            done={!active}
            tip={formTip}
            key={`${currentEx.id}:${shownIdx}`}
            setNum={shownIdx + 1}
            setCount={currentEx.sets.length}
            weight={shown.weight}
            reps={shown.reps}
            rir={shown.rir}
            warmup={shown.warmup}
            unit={weightUnit}
            step={memberStep(profile?.weightStep, weightUnit === 'lbs' ? 'lbs' : 'kg') ?? (weightUnit === 'lbs' ? 5 : 2.5)}
            last={shown.suggestion ? { weight: shown.suggestion.lastWeight, reps: shown.suggestion.lastReps } : undefined}
            suggestion={shown.suggestion}
            onWeight={(weight) => updateSet(currentExIdx, shownIdx, { weight, seeded: 'set' })}
            onReps={(reps) => updateSet(currentExIdx, shownIdx, { reps })}
            onRir={(rir) => updateSet(currentExIdx, shownIdx, { rir })}
            onComplete={() => completeSet(currentExIdx, shownIdx)}
          />
        ) : <>{formTip && <div className="py-3"><TipLine tip={formTip} /></div>}{setRows}</>}
        {allExercisesDone && !completeModal && !held && (
          <button type="button" onClick={() => setCompleteModal(true)} className="sl-cta mt-3"><CheckCircle /> Finish Workout</button>
        )}
      </div>

      {/* Everything that is not needed for every set. */}
      <Modal open={menuOpen} onClose={() => setMenuOpen(false)} title={menuSets ? 'Sets' : 'Workout Options'} subtitle={currentEx.name}
        icon={<span className="sl-kit"><KitIcon kit={kitOf(currentEx.name)} /></span>}>
        <div className="sl-menu">
          {menuSets ? (
            <>
              <button type="button" className="sl-back" onClick={() => setMenuSets(false)}><ChevronLeft aria-hidden /> All options</button>
              {typeof currentEx.rpe === 'number' && currentEx.rpe > 0 && (
                <p className="text-sm text-text-secondary px-3 pb-1">Effort: RPE {currentEx.rpe}/10, {rpeMeaning(currentEx.rpe)}</p>
              )}
              <ExerciseProgressCard compact userId={user?.uid} exerciseName={currentEx.name} unit={weightUnit === 'lbs' ? 'lb' : 'kg'} />
              {setRows}
            </>
          ) : (
            <>
              <div className="sl-step">
                <button type="button" className="sl-icon" disabled={currentExIdx === 0} onClick={() => setCurrentExIdx((i) => i - 1)} aria-label="Previous exercise"><ChevronLeft /></button>
                <p><b>{currentEx.name}</b><span>Exercise {currentExIdx + 1} of {exStates.length}</span></p>
                <button type="button" className="sl-icon" disabled={currentExIdx >= exStates.length - 1} onClick={() => setCurrentExIdx((i) => i + 1)} aria-label="Next exercise"><ChevronRight /></button>
              </div>
              {active && (
                <button type="button" className="hot" onClick={closeMenu(() => skipSet(currentExIdx, activeIdx))}>
                  <FastForward aria-hidden /><span><b>Skip this set</b><small>{activeIdx < currentEx.sets.length - 1 ? `Go to set ${activeIdx + 2}` : nextEx ? 'Move to the next exercise' : 'Finish the workout'}</small></span><ChevronRight aria-hidden />
                </button>
              )}
              {canLinkNext && (
                <button type="button" data-testid="superset-toggle" aria-pressed={links.has(currentExIdx)} onClick={() => setLinks((l) => toggleSuperset(l, currentExIdx))}>
                  <Link2 className="-rotate-45" aria-hidden /><span><b>Superset with next</b><small>{links.has(currentExIdx) ? 'Joined. Tap to undo' : 'Combine with the next exercise'}</small></span>{links.has(currentExIdx) ? <Check aria-hidden /> : <ChevronRight aria-hidden />}
                </button>
              )}
              {active && active.weight > 0 && usesPlates(currentEx.name) && <PlateCalculatorButton row targetWeight={active.weight} unit={weightUnit} />}
              {lifting && (
                <button type="button" onClick={() => setMenuSets(true)}>
                  <SlidersHorizontal aria-hidden /><span><b>Sets</b><small>See and change your sets</small></span><ChevronRight aria-hidden />
                </button>
              )}
              {!currentEx.isCardio && !currentEx.isHiit && (
                <button type="button" className="dark" disabled={!canSwapNow} onClick={closeMenu(() => setSwapOpen(true))}>
                  <Zap aria-hidden /><span><b>Swap exercise</b><small>{canSwapNow ? 'Same muscles' : 'Before your first set only'}</small></span>{canSwapNow && <em>View <ChevronRight aria-hidden /></em>}
                </button>
              )}
            </>
          )}
        </div>
      </Modal>

      {/* ── Rest Timer Pill ───────────────────────────────────────────── */}
      <AnimatePresence>
        {restSeconds !== null && (
          <RestPill
            seconds={restSeconds}
            total={restTotal}
            paused={restPaused}
            doneLabel={restDoneLabel}
            nextLabel={restNextLabel}
            onSkip={skipRest}
            onExtend={extendRest}
            onPause={pauseRest}
            onResume={resumeRest}
          />
        )}
      </AnimatePresence>

      {/* ── Quit Modal ────────────────────────────────────────────────── */}
      <Modal open={swapOpen} onClose={() => { setSwapOpen(false); setSwapPick(null); }} title="Swap exercise">
        {currentEx && swapPick && (
          <div className="space-y-3" data-testid="swap-how-long">
            <p className="text-sm text-text-secondary"><span className="text-white font-semibold">{swapPick.name}</span> instead of <span className="text-white font-semibold">{currentEx.name}</span>. Just today, or every time it comes up in this program?</p>
            <div className="grid grid-cols-2 gap-3">
              <Button variant="secondary" onClick={() => swapTo(swapPick.name, swapPick.videoUrl)}>Just today</Button>
              <Button onClick={() => swapTo(swapPick.name, swapPick.videoUrl, true)}>Always</Button>
            </div>
            <button type="button" onClick={() => setSwapPick(null)} className="w-full h-11 text-sm font-semibold text-text-secondary">Back to the list</button>
          </div>
        )}
        {currentEx && !swapPick && (
          <div className="space-y-3">
            <p className="text-sm text-text-secondary">Replace <span className="text-white font-semibold">{currentEx.name}</span>{canKeepSwap ? '. You choose next if it is just today or always.' : ' for today. Same sets, reps and rest. Your program stays as it is.'}</p>
            <div className="space-y-2 max-h-[50vh] overflow-y-auto">
              {flagged.length > 0 && swapList.length > 0 && (
                <p className="text-[11px] font-semibold text-text-secondary px-1">These do not load your {flaggedText}.</p>
              )}
              {flagged.length > 0 && swapList.length === 0 && (
                <p data-testid="no-safe-swap" className="text-xs text-white leading-snug rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2.5">
                  Every like-for-like swap for this movement also loads your {flaggedText}. Skip it today, or check with a doctor or physiotherapist before you train it.
                </p>
              )}
              {currentEx.swappedFrom && (
                <button data-testid="swap-back" onClick={() => pickSwap(currentEx.swappedFrom!)} className="w-full text-left rounded-xl px-3.5 py-3 flex items-center justify-between gap-3 hover:bg-white/5" style={{ backgroundColor: 'var(--card-glass-bg)', border: '1px solid var(--card-glass-border)' }}>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-white truncate">{currentEx.swappedFrom}</span>
                    <span className="block text-[11px] text-text-tertiary">Back to the program&apos;s exercise</span>
                  </span>
                  <ArrowLeftRight className="w-4 h-4 text-accent flex-shrink-0" />
                </button>
              )}
              {swapList.map((o) => (
                <button key={o.name} onClick={() => pickSwap(o.name, o.videoUrl)} className="w-full text-left rounded-xl px-3.5 py-3 flex items-center justify-between gap-3 hover:bg-white/5" style={{ backgroundColor: 'var(--card-glass-bg)', border: '1px solid var(--card-glass-border)' }}>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-white truncate">{o.name}</span>
                    <span className="block text-[11px] text-text-tertiary">{o.note}{o.videoUrl ? ' · has a demo' : ''}</span>
                  </span>
                  <ArrowLeftRight className="w-4 h-4 text-accent flex-shrink-0" />
                </button>
              ))}
            </div>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (swapCustom.trim()) pickSwap(swapCustom.trim()); }}>
              <input id="swap-custom" value={swapCustom} onChange={(e) => setSwapCustom(e.target.value)} placeholder="Or type another exercise" maxLength={60}
                className="flex-1 min-w-0 rounded-xl px-3 py-2.5 text-sm bg-surface-elevated text-white placeholder:text-text-tertiary border border-white/10 focus:outline-none focus:border-accent/60" />
              <Button size="sm" type="submit" disabled={!swapCustom.trim()}>Use</Button>
            </form>
          </div>
        )}
      </Modal>

      <Modal open={quitModal} onClose={() => setQuitModal(false)} title="Quit Workout?">
        <div className="space-y-4">
          <div className="flex items-start gap-3 p-3 bg-danger/10 border border-danger/20 rounded-xl">
            <AlertTriangle className="w-5 h-5 text-danger flex-shrink-0 mt-0.5" />
            <p className="text-sm text-text-secondary">
              You&apos;ve completed {completedSets} of {totalSets} sets. Quit without saving?
            </p>
          </div>
          <div className="flex gap-3">
            <Button variant="ghost" fullWidth onClick={() => setQuitModal(false)}>Continue</Button>
            <Button variant="danger" fullWidth onClick={() => { draftStore.remove(sessionKey); trackEvent('WorkoutAbandoned', { programId: programId ?? 'free', dow }); router.replace('/training'); }}>Quit</Button>
          </div>
        </div>
      </Modal>

      {/* ── Complete Modal ────────────────────────────────────────────── */}
      <Modal open={completeModal} onClose={() => { if (!saving) { setCompleteModal(false); setHeldEx(null); } }} title={saved ? '🎉 Saved!' : 'Workout Complete!'}>
        {saved && workoutResult ? (
          <>
          <StrengthResults score={strengthScore} />
          <WorkoutShareCard
            duration={workoutResult.duration}
            completedSets={completedSets}
            exerciseCount={exStates.length}
            xpEarned={workoutResult.xpEarned}
            newPowerLevel={workoutResult.newPowerLevel}
            streak={profile?.statsCache?.streak ?? profile?.stats?.streak ?? 0}
            newAchievements={workoutResult.newAchievements}
            newQuests={workoutResult.newQuests}
            onContinue={() => { refreshProfile().catch(() => {}); router.replace('/dashboard'); }}
          />
          </>
        ) : (
          <div className="space-y-4">
            <div className="text-center py-4">
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', bounce: 0.5, delay: 0.1 }}
              >
                <span className="ws-complete-ring mx-auto mb-4 w-24 h-24 rounded-full flex items-center justify-center">
                  <Check className="w-11 h-11" strokeWidth={2.5} />
                </span>
              </motion.div>
              <p className="text-2xl font-black text-white">Workout Complete!</p>
              <p className="text-text-secondary text-sm mt-1">
                {completedSets} sets completed · {Math.round((Date.now() - startTime) / 60000)} min
              </p>
            </div>
            <button disabled={saving} onClick={saveWorkout} className="w-full h-14 rounded-full ws-cta font-black text-base flex items-center justify-center gap-2 disabled:opacity-70">
              {saving ? 'Saving…' : 'Save Workout'}
            </button>
            <Button variant="ghost" fullWidth onClick={() => { draftStore.remove(sessionKey); router.replace('/dashboard'); }}>
              Skip Save
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
}
