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
export type Lengthed = { weeks?: number; ongoing?: boolean; daysPerWeek?: number } | null | undefined;

export const isOngoing = (p: Lengthed): boolean => p?.ongoing === true;

/** "12 weeks" · "1 week" · "Ongoing" */
export function lengthLabel(p: Lengthed): string {
  if (isOngoing(p)) return 'Ongoing';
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
 * An ongoing program is ONE week repeating, so week-ranged phases have
 * nothing to range over.
 */
export function ongoingProblem(p: { ongoing?: boolean; phases?: unknown[] | null }): string | null {
  if (p.ongoing !== true) return null;
  return (p.phases?.length ?? 0) > 0
    ? 'An ongoing program repeats one week, so it cannot have phases. Remove the phases, or turn Ongoing off.'
    : null;
}

/** The `weeks` value to store: the admin's number, or the placeholder for an ongoing program. */
export function storedWeeks(p: { ongoing?: boolean; weeks: number }): number {
  return p.ongoing === true ? ONGOING_STORED_WEEKS : p.weeks;
}
