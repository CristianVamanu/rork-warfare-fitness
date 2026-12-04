/**
 * Two answers from onboarding, and what they do.
 *
 *  - Session length: how long the member can train. Used to prefer programs
 *    whose sessions fit, and to offer a shorter version of a long day.
 *  - Areas to protect: body areas the member flagged. An exercise that loads
 *    one is marked in the workout and a swap is OFFERED. Nothing is changed
 *    for them: we are not medical professionals, and a coach-written program
 *    is not rewritten on the strength of one quiz answer.
 *
 * Pure functions, unit-tested. The "does this lift load this area" judgement
 * is the one the AI program builder already uses (lib/aiProgram).
 */
import { AREAS, loadsArea, type AreaId } from './aiProgram';
import type { Program, ProgramDay } from '@/types';

export const SESSION_MINUTES = [30, 45, 60, 90] as const;
export type SessionMinutes = typeof SESSION_MINUTES[number];
export const isSessionMinutes = (v: unknown): v is SessionMinutes => SESSION_MINUTES.includes(v as SessionMinutes);

const AREA_IDS = new Set<string>(AREAS.map((a) => a.id));
/** The flagged areas from a stored value, dropping anything unknown. */
export function cleanAreas(v: unknown): AreaId[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((x): x is AreaId => typeof x === 'string' && AREA_IDS.has(x)))];
}
export const areaLabel = (id: AreaId): string => AREAS.find((a) => a.id === id)?.label ?? id;

/** Which of the member's flagged areas this exercise loads. */
export function flaggedAreas(ex: { name: string; muscleGroup?: string }, avoid: readonly AreaId[]): AreaId[] {
  if (!avoid.length || !ex.name) return [];
  return avoid.filter((a) => loadsArea(a, ex.name, ex.muscleGroup));
}

/** The fields the estimate reads; both a program's exercise and a live workout's fit. */
export interface TimedExercise {
  sets?: number; targetSets?: number;
  reps?: number | string;
  restSeconds?: number;
  isCardio?: boolean; cardioDurationSeconds?: number;
  isHiit?: boolean; hiitWorkSeconds?: number; hiitRestSeconds?: number; hiitRounds?: number;
}

// Deliberately on the generous side. With a 40-second set and a minute to
// change over, a six-exercise gym day came out at 35 minutes, which nobody
// loading a bar and waiting for a rack has ever managed.
const WORK_SECONDS = 60;        // one working set, set-up to rack
const CHANGEOVER_SECONDS = 120; // moving to the next exercise, loading, a warm-up set
const WARMUP_SECONDS = 300;

/** A distance written in the reps field ("5 miles", "3km"), as seconds at an easy pace. */
function distanceSeconds(reps: number | string | undefined): number {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(mi|mile|miles|km|k|m)\b/i.exec(String(reps ?? ''));
  if (!m) return 0;
  const n = parseFloat(m[1]);
  if (/^m$/i.test(m[2])) return n * 0.375; // metres, at the same easy pace
  return /^mi/i.test(m[2]) ? n * 600 : n * 375;
}

export function exerciseSeconds(ex: TimedExercise): number {
  const sets = Math.max(1, ex.targetSets ?? ex.sets ?? 1);
  const rest = Math.max(0, ex.restSeconds ?? 0);
  if (ex.isHiit) return Math.max(1, ex.hiitRounds ?? 1) * ((ex.hiitWorkSeconds ?? 30) + (ex.hiitRestSeconds ?? 30));
  const dist = distanceSeconds(ex.reps);
  if (dist > 0) return sets * dist + (sets - 1) * rest;
  if (ex.isCardio) return sets * Math.max(60, ex.cardioDurationSeconds ?? 300) + (sets - 1) * rest;
  return sets * WORK_SECONDS + (sets - 1) * rest;
}

/** About how long a session takes, in whole minutes. An estimate, shown as "about". */
export function estimateSessionMinutes(exercises: readonly TimedExercise[]): number {
  if (!exercises.length) return 0;
  const total = WARMUP_SECONDS + exercises.reduce((s, e) => s + exerciseSeconds(e) + CHANGEOVER_SECONDS, 0);
  return Math.round(total / 60);
}

/** A program's typical session: the middle one of its training days, across every phase. */
export function programSessionMinutes(p: Pick<Program, 'phases' | 'schedule'>): number | null {
  const fromPhases = (p.phases ?? []).flatMap((ph) => ph.schedule ?? []);
  const days: ProgramDay[] = fromPhases.length ? fromPhases : (p.schedule ?? []);
  const mins = days.filter((d) => !d.isRest && (d.exercises?.length ?? 0) > 0).map((d) => estimateSessionMinutes(d.exercises)).sort((a, b) => a - b);
  return mins.length ? mins[Math.floor(mins.length / 2)] : null;
}

/** Sessions this far over the member's limit are still "about the right length". */
export const SESSION_SLACK_MINUTES = 10;

/**
 * Points a program loses for sessions longer than the member can do.
 * Nothing inside the slack; then one point per ten minutes over, capped at 5.
 * Deliberately below a goal match (10) and an exact level match (6): time is
 * a preference the workout can adapt to with a shorter session, not a reason
 * to hand someone the wrong goal.
 */
export function sessionLengthPenalty(programMinutes: number | null, limit: number | undefined): number {
  if (!programMinutes || !limit) return 0;
  const over = programMinutes - limit - SESSION_SLACK_MINUTES;
  return over <= 0 ? 0 : Math.min(5, over / 10);
}

/**
 * How many exercises to keep, from the top, for a session of about `limit`
 * minutes. Programs are written main lifts first, accessories last, so the
 * cut comes off the end. Never below three, and never past `locked`: an
 * exercise already started stays.
 */
export function shortSessionKeep(exercises: readonly TimedExercise[], limit: number, locked = 0): number {
  const floor = Math.min(exercises.length, Math.max(3, locked));
  let keep = exercises.length;
  while (keep > floor && estimateSessionMinutes(exercises.slice(0, keep)) > limit + SESSION_SLACK_MINUTES) keep--;
  return keep;
}
