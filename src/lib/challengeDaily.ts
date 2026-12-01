/**
 * Daily challenges: the rules, with no clock and no storage.
 *
 * A daily challenge runs for a set number of days from the day the member
 * starts. Each day has packs (tasks). In 'all' mode the day counts once
 * every pack is done; in 'pick' mode any one pack will do; in 'rotate'
 * mode each day has one pack, taken in turn. A missed day
 * spends a rest pass; one miss more than the passes allow and the run has
 * failed, and the member starts again from day 1. The days are calendar
 * days in the member's own time zone, the same as the 30-day Ripz
 * challenge. Pure, so the server route and the screen agree and the tests
 * can pin every promise.
 */
import type { Challenge, ChallengeTask, DailyRecord } from '@/types';

export const MAX_DAYS = 365;
export const MAX_TASKS = 8;

type DailyChallenge = Pick<Challenge, 'days' | 'restPasses' | 'taskMode' | 'tasks'>;

export const totalDays = (c: DailyChallenge) => Math.min(MAX_DAYS, Math.max(1, Math.round(Number(c.days) || 30)));
export const passesFor = (c: DailyChallenge) => Math.max(0, Math.round(Number(c.restPasses) || 0));
export const tasksOf = (c: DailyChallenge): ChallengeTask[] => (Array.isArray(c.tasks) ? c.tasks.slice(0, MAX_TASKS) : []);

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const isDateKey = (s: unknown): s is string => typeof s === 'string' && DATE.test(s);

/** Day number of `today` for a run that began on `startedOn` (1-based). */
export function dayNumber(startedOn: string, today: string): number {
  const a = Date.UTC(+startedOn.slice(0, 4), +startedOn.slice(5, 7) - 1, +startedOn.slice(8, 10));
  const b = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10));
  return Math.round((b - a) / 86_400_000) + 1;
}

/** The packs due on a given day: all of them, or in 'rotate' mode the one whose turn it is. */
export function tasksForDay(c: DailyChallenge, day: number): ChallengeTask[] {
  const tasks = tasksOf(c);
  if (c.taskMode !== 'rotate' || tasks.length === 0) return tasks;
  return [tasks[(Math.max(1, day) - 1) % tasks.length]];
}

/** Is everything a day asks for done? */
export function dayComplete(c: DailyChallenge, done: Record<string, number> | undefined, day = 1): boolean {
  const tasks = tasksForDay(c, day);
  if (!done || tasks.length === 0) return false;
  const n = tasks.filter((t) => done[t.id] != null).length;
  return c.taskMode === 'pick' ? n >= 1 : n === tasks.length;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/**
 * What a pack asks for on a given day: null for a tick-box task, otherwise
 * a number inside the day's range. The range slides from the start range
 * on day 1 to the end range on the last day. The number is fixed by the
 * seed (member + challenge), so opening the pack twice shows the same one.
 */
export type DailyLevel = 'beginner' | 'intermediate' | 'advanced';
export const DAILY_LEVELS: { id: DailyLevel; label: string }[] = [
  { id: 'beginner', label: 'Beginner' }, { id: 'intermediate', label: 'Intermediate' }, { id: 'advanced', label: 'Advanced' },
];
/** How much of the full amount each level is asked for: the same split as Ripz. */
export const LEVEL_SCALE: Record<DailyLevel, number> = { beginner: 0.25, intermediate: 0.55, advanced: 1 };
export const isDailyLevel = (v: unknown): v is DailyLevel => v === 'beginner' || v === 'intermediate' || v === 'advanced';
/** Does this challenge have anything a level could scale? Tick-box packs have no number. */
export const hasLevels = (c: DailyChallenge & { levels?: boolean }) => c.levels === true && tasksOf(c).some((t) => t.unit !== 'check' && Number(t.startMin) > 0);

/** The badge a finish earns at each level. */
export type LevelTier = 'bronze' | 'silver' | 'gold';
export const LEVEL_TIER: Record<DailyLevel, LevelTier> = { beginner: 'bronze', intermediate: 'silver', advanced: 'gold' };
export const TIER_LABEL: Record<LevelTier, string> = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold' };
export const TIER_COLOR: Record<LevelTier, string> = { bronze: '#CD8B5A', silver: '#C9CED6', gold: '#F5C542' };
export const isTier = (v: unknown): v is LevelTier => v === 'bronze' || v === 'silver' || v === 'gold';
const LEVEL_ORDER: DailyLevel[] = ['beginner', 'intermediate', 'advanced'];
export const levelRank = (l: DailyLevel) => LEVEL_ORDER.indexOf(l);
export const tierRank = (t: LevelTier | null | undefined) => (t ? ['bronze', 'silver', 'gold'].indexOf(t) : -1);
export const nextLevel = (l: DailyLevel): DailyLevel | null => LEVEL_ORDER[levelRank(l) + 1] ?? null;
/** Days at a level before the next one is offered. */
export const LEVEL_UP_AFTER = 7;
type LevelRec = { level?: DailyLevel; levelSince?: number; levelFrom?: DailyLevel } | null | undefined;
/** The last day a move up still counts for the higher badge: the halfway day. */
export const levelUpDeadline = (total: number) => Math.max(1, Math.ceil(total / 2));
/** The level a member may move up to today, or null. Up only, after a week at the current one. */
export function levelUpOffer(c: DailyChallenge & { levels?: boolean }, rec: LevelRec, day: number): DailyLevel | null {
  if (!hasLevels(c) || !rec) return null;
  const cur = isDailyLevel(rec.level) ? rec.level : 'advanced';
  if (day - (rec.levelSince ?? 1) < LEVEL_UP_AFTER) return null;
  return nextLevel(cur);
}
/** The badge a finished run earns. A level reached after the halfway day
 *  counts as the one before it, so nobody jumps to gold on the last day. */
export function finishTier(c: DailyChallenge & { levels?: boolean }, rec: LevelRec, total: number): LevelTier | null {
  if (!hasLevels(c)) return null;
  const cur = isDailyLevel(rec?.level) ? rec!.level! : 'advanced';
  const late = (rec?.levelSince ?? 1) > levelUpDeadline(total) && isDailyLevel(rec?.levelFrom);
  return LEVEL_TIER[late ? rec!.levelFrom! : cur];
}

/** The range a pack can deal on a given day, or null for a tick-box task.
 *  A level below advanced scales the range down. */
export function taskRange(task: ChallengeTask, day: number, total: number, level: DailyLevel = 'advanced'): { min: number; max: number; step: number } | null {
  if (task.unit === 'check') return null;
  const sMin = Number(task.startMin);
  if (!(sMin > 0)) return null;
  const sMax = Number(task.startMax) > 0 ? Math.max(sMin, Number(task.startMax)) : sMin;
  const eMin = Number(task.endMin) > 0 ? Number(task.endMin) : sMin;
  const eMax = Number(task.endMax) > 0 ? Math.max(eMin, Number(task.endMax)) : Math.max(eMin, sMax);
  const k = total <= 1 ? 0 : Math.min(1, Math.max(0, (day - 1) / (total - 1)));
  const scale = LEVEL_SCALE[level] ?? 1;
  const lo = (sMin + (eMin - sMin) * k) * scale, hi = Math.max(lo, (sMax + (eMax - sMax) * k) * scale);
  const step = hi >= 40 ? 5 : 1;
  const a = Math.max(1, Math.round(lo / step)), b = Math.max(a, Math.round(hi / step));
  return { min: a * step, max: b * step, step };
}

export function taskTarget(task: ChallengeTask, day: number, total: number, seed: string, level: DailyLevel = 'advanced'): number | null {
  const r = taskRange(task, day, total, level);
  if (!r) return null;
  const n = (r.max - r.min) / r.step;
  return r.min + (hash(`${seed}|${task.id}|${day}`) % (n + 1)) * r.step;
}

export type DailyState = 'none' | 'active' | 'failed' | 'complete';
export interface DailyView {
  state: DailyState;
  /** Today's day number, 1..total (total once past the end). */
  day: number;
  total: number;
  doneToday: boolean;
  /** Task ids done today. */
  doneTasks: string[];
  doneCount: number;
  missed: number;
  passesLeft: number;
  /** One entry per day 1..total. */
  grid: ('done' | 'missed' | 'today' | 'ahead')[];
}

export function dailyView(c: DailyChallenge, rec: DailyRecord | null | undefined, today: string): DailyView {
  const total = totalDays(c), passes = passesFor(c);
  const empty: DailyView = { state: 'none', day: 1, total, doneToday: false, doneTasks: [], doneCount: 0, missed: 0, passesLeft: passes, grid: Array(total).fill('ahead') };
  if (!rec || !isDateKey(rec.startedOn) || !isDateKey(today)) return empty;
  const raw = dayNumber(rec.startedOn, today);
  if (raw < 1) return empty; // clock moved backwards: treat as not started
  const log = rec.log ?? {};
  const isDone = (d: number) => dayComplete(c, log[String(d)]?.done, d);
  const day = Math.min(total, raw), past = raw > total;
  let missed = 0, doneCount = 0;
  const grid: DailyView['grid'] = [];
  for (let d = 1; d <= total; d++) {
    if (isDone(d)) { doneCount++; grid.push('done'); }
    else if (d < raw) { missed++; grid.push('missed'); }
    else if (d === raw) grid.push('today');
    else grid.push('ahead');
  }
  const state: DailyState = missed > passes ? 'failed' : (isDone(total) || past) ? 'complete' : 'active';
  const doneTasks = past ? [] : Object.keys(log[String(day)]?.done ?? {});
  return { state, day, total, doneToday: !past && isDone(day), doneTasks, doneCount, missed, passesLeft: Math.max(0, passes - missed), grid };
}

/**
 * Marks one pack done for today and returns the new record, or an error
 * the caller can show. `amount` is what was done (reps, seconds); a
 * tick-box task records 1.
 */
export function logTask(c: DailyChallenge, rec: DailyRecord, today: string, taskId: string, amount: number): { rec: DailyRecord; view: DailyView } | { error: string } {
  const before = dailyView(c, rec, today);
  if (before.state === 'none') return { error: 'Start the challenge first.' };
  if (before.state === 'failed') return { error: 'This run is over. Start again from day 1.' };
  if (before.state === 'complete') return { error: 'You have already finished this challenge.' };
  const task = tasksForDay(c, before.day).find((t) => t.id === taskId);
  if (!task) return { error: 'That pack is not part of today.' };
  const key = String(before.day);
  const dayLog = rec.log?.[key] ?? { date: today, done: {} };
  if (dayLog.done[taskId] != null) return { rec, view: before };
  const value = task.unit === 'check' ? 1 : Math.min(100000, Math.max(1, Math.round(Number(amount) || 0)));
  const next: DailyRecord = { ...rec, log: { ...(rec.log ?? {}), [key]: { date: today, done: { ...dayLog.done, [taskId]: value } } } };
  return { rec: next, view: dailyView(c, next, today) };
}

/**
 * Reopens today: removes what was logged for today's day, for a day marked
 * by mistake. Only today, only while the run is still going. Earlier days
 * and a finished challenge stay as they are.
 */
export function undoToday(c: DailyChallenge, rec: DailyRecord, today: string): { rec: DailyRecord; view: DailyView } | { error: string } {
  const v = dailyView(c, rec, today);
  if (v.state !== 'active') return { error: v.state === 'complete' ? 'A finished challenge cannot be reopened.' : 'There is nothing to undo.' };
  const key = String(v.day);
  if (!rec.log?.[key]) return { error: 'There is nothing to undo.' };
  const log = { ...rec.log }; delete log[key];
  const next = { ...rec, log };
  return { rec: next, view: dailyView(c, next, today) };
}

/** "45 reps", "2:30", "20 min". */
export function formatTarget(task: Pick<ChallengeTask, 'unit'>, n: number | null): string {
  if (n == null) return '';
  if (task.unit === 'seconds') return n >= 60 ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}` : `${n} sec`;
  if (task.unit === 'minutes') return `${n} min`;
  return `${n} reps`;
}

/** The member's local hour at which an unfinished day is nudged: early evening. */
export const DAILY_REMINDER_HOUR = 18;

/**
 * The evening reminder for a daily challenge, or null when none is due:
 * only in the reminder hour, only while the run is active and today is
 * still open, and at most once a day (`lastSent` is the date of the last
 * one). The wording follows what is at stake.
 */
export function dailyReminder(input: { challenge: DailyChallenge & { title?: string }; rec: DailyRecord | null | undefined; today: string; localHour: number; lastSent?: string | null }): { title: string; body: string } | null {
  const { challenge: c, rec, today, localHour, lastSent } = input;
  if (localHour !== DAILY_REMINDER_HOUR || lastSent === today) return null;
  const v = dailyView(c, rec, today);
  if (v.state !== 'active' || v.doneToday) return null;
  const name = c.title || 'Your challenge';
  const tasks = tasksForDay(c, v.day);
  const left = c.taskMode === 'pick' ? 1 : tasks.length - v.doneTasks.length;
  const what = left === 1 ? '1 pack' : `${left} packs`;
  if (v.day === v.total) return { title: `${name}: day ${v.total}. The last one.`, body: `${what} to go and the challenge is yours.` };
  if (v.passesLeft === 0) return { title: `${name}: day ${v.day} is still open`, body: `${what} left. Miss today and you start again from day 1.` };
  return { title: `${name}: day ${v.day} of ${v.total}`, body: `${what} left today. Get it done before midnight.` };
}
