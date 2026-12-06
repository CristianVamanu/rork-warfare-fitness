/**
 * Which notice the watch card shows under its tiles.
 *
 * "Nothing recorded today yet" is normal first thing in the morning, before
 * the watch has handed the night over to the phone. It used to be treated the
 * same as "this app has never been given any data", so a member whose access
 * was working was asked to allow access again every morning. When recent days
 * did arrive, access is proven and an empty today is only a wait.
 */
type Day = { steps?: number | null; sleepMinutes?: number | null; restingHeartRate?: number | null; avgHeartRate?: number | null; activeKcal?: number | null; totalKcal?: number | null } | null | undefined;

export const dayHasWatchData = (d: Day): boolean =>
  !!d && (d.steps != null || d.sleepMinutes != null || d.restingHeartRate != null || d.avgHeartRate != null || d.activeKcal != null || d.totalKcal != null);

/** True when any of the given earlier days carries data from the phone's health app. */
export const recentWatchData = (days: Day[]): boolean => days.some(dayHasWatchData);

export type WatchNotice = 'none' | 'partial' | 'empty';

export function watchNotice(a: { busy: boolean; todayEmpty: boolean; noSource: boolean; failed: boolean; recentData: boolean }): WatchNotice {
  if (a.busy) return 'none';
  if (a.failed && !a.todayEmpty) return 'partial';
  if (a.failed || a.noSource) return 'empty';
  if (a.todayEmpty && !a.recentData) return 'empty';
  return 'none';
}
