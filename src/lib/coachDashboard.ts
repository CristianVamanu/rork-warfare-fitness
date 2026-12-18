/**
 * The coach dashboard's client summary. Pure, so the "who needs attention"
 * rules are tested without a database.
 */
export interface CoachClient {
  uid: string;
  name: string;
  photo: string | null;
  /** ms since epoch, or null when the account has never recorded activity. */
  lastActiveAt: number | null;
  streak: number;
  /** Workout completion times in the last 30 days, ms since epoch. */
  workoutsAt: number[];
  totalWorkouts: number;
  program: { name: string; done: number; total: number } | null;
  weightKg: number | null;
  /** True while the member is paying for 1:1 coaching. */
  coaching?: boolean;
  ptTest: { totalScore: number; tier: string; pushups: number; situps: number; runMinutes: number; at: number | null } | null;
}

export type Attention = 'no-program' | 'inactive' | 'slipping' | null;

export interface CoachRow extends CoachClient {
  workouts7: number;
  workouts30: number;
  lastWorkoutAt: number | null;
  attention: Attention;
}

const DAY = 86400000;

/**
 * no-program: nothing to follow. inactive: no workout in 14 days (or ever).
 * slipping: trained in the last 14 days but not in the last 7.
 */
export function summariseClient(c: CoachClient, now: number): CoachRow {
  const within = (days: number) => c.workoutsAt.filter((t) => t > now - days * DAY && t <= now).length;
  const last = c.workoutsAt.length ? Math.max(...c.workoutsAt) : null;
  const workouts7 = within(7), workouts14 = within(14);
  const attention: Attention = !c.program ? 'no-program' : workouts14 === 0 ? 'inactive' : workouts7 === 0 ? 'slipping' : null;
  return { ...c, workouts7, workouts30: within(30), lastWorkoutAt: last, attention };
}

/** Clients who need the coach first, then the most recently trained. */
export function sortRows(rows: CoachRow[]): CoachRow[] {
  const rank = (a: Attention) => (a === 'inactive' ? 0 : a === 'slipping' ? 1 : a === 'no-program' ? 2 : 3);
  return [...rows].sort((x, y) => rank(x.attention) - rank(y.attention) || (y.lastWorkoutAt ?? 0) - (x.lastWorkoutAt ?? 0) || x.name.localeCompare(y.name));
}

export function teamTotals(rows: CoachRow[]) {
  return {
    clients: rows.length,
    activeThisWeek: rows.filter((r) => r.workouts7 > 0).length,
    needAttention: rows.filter((r) => r.attention === 'inactive' || r.attention === 'slipping').length,
    workouts7: rows.reduce((n, r) => n + r.workouts7, 0),
  };
}

export const ATTENTION_LABEL: Record<Exclude<Attention, null>, string> = {
  'no-program': 'No program', inactive: 'No workout in 14 days', slipping: 'No workout this week',
};
