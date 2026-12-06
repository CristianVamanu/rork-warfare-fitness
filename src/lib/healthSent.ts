/**
 * What this device last sent to the server for each health day, so a sync
 * that finds nothing new sends nothing.
 *
 * The phone is re-read every two minutes while Home is open, and every read
 * used to be posted and written whether or not a number had moved: three
 * writes a tick, for a step count that had not changed.
 *
 * Rules that keep this safe:
 *  - Keyed by account. Another account on the same phone starts empty, so it
 *    sends everything.
 *  - A day is remembered only after the server confirmed the write. A failed
 *    or offline send is therefore tried again on the next sync.
 *  - The fingerprint covers every field of the day, so a change to any
 *    metric (or to the day's workouts) is a change.
 *  - The daily 30-day sync ignores this and sends every day (see
 *    native/health syncHealth), which repairs anything the server lost.
 */
const KEY = 'wf-health-sent:v1';
const KEEP_DAYS = 45;

interface Store { uid: string; days: Record<string, string> }
let mem: Store | null = null;

/** Stable text for a value: object keys sorted, empty fields left out. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined && o[k] !== null).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}

export const dayFingerprint = (day: object): string => stable(day);

function load(uid: string): Store {
  if (mem?.uid === uid) return mem;
  let next: Store = { uid, days: {} };
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Store | null;
    if (p && p.uid === uid && p.days && typeof p.days === 'object') next = { uid, days: { ...p.days } };
  } catch { /* unreadable or blocked storage: start empty and send everything */ }
  mem = next;
  return next;
}

/** The days whose values differ from what this device last had confirmed for this account. */
export function changedDays<T extends { date: string }>(uid: string, days: T[]): T[] {
  const s = load(uid);
  return days.filter((d) => s.days[d.date] !== dayFingerprint(d));
}

/** Call only after the server confirmed these days. */
export function markSent(uid: string, days: { date: string }[], now = Date.now()): void {
  const s = load(uid);
  for (const d of days) s.days[d.date] = dayFingerprint(d);
  const oldest = new Date(now - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
  for (const date of Object.keys(s.days)) if (date < oldest) delete s.days[date];
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* quota or private mode: memory copy still works this session */ }
}

/** Forget everything (tests, and anything that wants the next sync to send all). */
export function forgetSent(): void {
  mem = null;
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
