/**
 * How long a program is, in words — for every place that used to print
 * `${program.weeks} weeks`.
 *
 * An ONGOING program (Program.ongoing) is one week that repeats with no end:
 * it never completes, has no "Day X of Y" and no percentage. Its `weeks`
 * field still holds a number (the builder stores 52) purely so code that
 * predates the flag has something valid to read; it is not a length and must
 * never be shown. Reading the length through these helpers is what keeps
 * "52 weeks" from appearing on a program that has no end.
 */
export type Lengthed = { weeks?: number; ongoing?: boolean; cycleWeeks?: number | null; daysPerWeek?: number } | null | undefined;

export const isOngoing = (p: Lengthed): boolean => p?.ongoing === true;

/**
 * How many weeks an ongoing program runs before it starts again at week 1.
 *
 * 1 is the plain case: one week, repeated. More than 1 is a repeating cycle
 * (say four weeks, each with its own sessions, then back to week 1). Read
 * from `cycleWeeks`; a program saved before cycles existed has none and is a
 * one-week cycle unless its phases say otherwise. Null for a fixed-length
 * program, which has no cycle.
 */
export function cycleWeeksOf(p: { ongoing?: boolean; cycleWeeks?: number | null; phases?: { endWeek?: number }[] | null } | null | undefined): number | null {
  if (p?.ongoing !== true) return null;
  const n = Math.floor(Number(p.cycleWeeks));
  if (Number.isFinite(n) && n >= 1) return Math.min(52, n);
  const lastPhaseEnd = Math.max(0, ...(p.phases ?? []).map((ph) => Math.floor(Number(ph?.endWeek)) || 0));
  return lastPhaseEnd >= 1 ? Math.min(52, lastPhaseEnd) : 1;
}

/** Where an absolute week (1-based, counting from enrolment) falls in the cycle. */
export function cyclePosition(absoluteWeek: number, cycleWeeks: number): { cycle: number; week: number } {
  const len = Math.max(1, Math.floor(cycleWeeks) || 1);
  const w0 = Math.max(0, Math.floor(absoluteWeek) - 1);
  return { cycle: Math.floor(w0 / len) + 1, week: (w0 % len) + 1 };
}

/** "12 weeks" · "1 week" · "Ongoing" */
export function lengthLabel(p: Lengthed): string {
  if (isOngoing(p)) {
    const c = cycleWeeksOf(p as { ongoing?: boolean; cycleWeeks?: number | null }) ?? 1;
    return c > 1 ? `Ongoing, ${c}-week cycle` : 'Ongoing';
  }
  const w = Math.max(1, Math.floor(Number(p?.weeks) || 1));
  return `${w} ${w === 1 ? 'week' : 'weeks'}`;
}

/** "12 wk" · "Ongoing" — for the compact library chip. */
export function lengthShort(p: Lengthed): string {
  return isOngoing(p) ? 'Ongoing' : `${Math.max(1, Math.floor(Number(p?.weeks) || 1))} wk`;
}

/** "12w" · "ongoing" — the admin list's terse form. */
export function lengthTerse(p: Lengthed): string {
  return isOngoing(p) ? 'ongoing' : `${Math.max(1, Math.floor(Number(p?.weeks) || 1))}w`;
}

/** Planned sessions across the program, or null when it has no end. */
export function totalSessions(p: Lengthed): number | null {
  if (isOngoing(p)) return null;
  return Math.max(1, Math.floor(Number(p?.weeks) || 1)) * Math.max(1, Math.floor(Number(p?.daysPerWeek) || 1));
}

/** "12 weeks · 4 days a week" · "Ongoing · 6 days a week" */
export function lengthAndDays(p: Lengthed): string {
  const d = Math.max(1, Math.floor(Number(p?.daysPerWeek) || 1));
  return `${lengthLabel(p)} · ${d} ${d === 1 ? 'day' : 'days'} a week`;
}

/** What the builder stores in `weeks` for an ongoing program (see the note above). */
export const ONGOING_STORED_WEEKS = 52;

/**
 * Why a program cannot be saved as ongoing, or null when it can.
 * Phases are allowed: they are the weeks of the cycle. What is checked here
 * is only the cycle length; that the phases cover it exactly is the same
 * check a fixed program's phases get against its length.
 */
export function ongoingProblem(p: { ongoing?: boolean; cycleWeeks?: number | null }): string | null {
  if (p.ongoing !== true) return null;
  const n = Number(p.cycleWeeks);
  if (!Number.isInteger(n) || n < 1 || n > 52) return 'An ongoing program needs a cycle length between 1 and 52 weeks.';
  return null;
}

/** The `weeks` value to store: the admin's number, or the placeholder for an ongoing program. */
export function storedWeeks(p: { ongoing?: boolean; weeks: number }): number {
  return p.ongoing === true ? ONGOING_STORED_WEEKS : p.weeks;
}
