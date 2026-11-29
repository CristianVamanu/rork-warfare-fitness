import type { Firestore } from 'firebase-admin/firestore';

/**
 * Strength challenges: time-boxed competitions on ratings, global (made by an
 * admin) or private to one trainer's clients (teamOf).
 *
 *   strengthChallenges/{id}                 the challenge
 *   strengthChallenges/{id}/entries/{uid}   one row per member who joined
 *
 * Rules that keep it fair:
 *  - Only members who joined are scored, and only workouts finished after
 *    they joined and inside the challenge window.
 *  - Everything is measured in ratings, which are already adjusted for sex
 *    and bodyweight, so a light lifter and a heavy one compete on the same scale.
 *  - A lift held for review (far above the top standard) never counts. An
 *    entry whose rating is under review is hidden from standings until cleared.
 *  - "Improvement" is measured from the rating at the moment of joining. A
 *    member with no rating yet starts from the first one they log in the challenge.
 */
export type ChallengeType = 'improvement' | 'highest' | 'rankups' | 'three_lift';
export const CHALLENGE_TYPES: Record<ChallengeType, { label: string; needsLift: boolean; unit: string }> = {
  improvement: { label: 'Biggest improvement', needsLift: true, unit: 'points gained' },
  highest: { label: 'Highest rating', needsLift: true, unit: 'rating' },
  rankups: { label: 'Most rank-ups', needsLift: false, unit: 'rank-ups' },
  three_lift: { label: 'Three-lift total', needsLift: false, unit: 'combined rating' },
};
export const THREE_LIFTS = ['bench', 'squat', 'deadlift'];

export interface StrengthChallenge {
  id: string; title: string; type: ChallengeType; exerciseId: string | null;
  startAt: number; endAt: number; teamOf: string | null; createdBy: string; finalized?: boolean;
}
export interface ChallengeEntry {
  uid: string; name: string; photo: string | null; joinedAt: number;
  /** Rating per lift when they joined (improvement baseline). */
  baseline: Record<string, number>;
  /** Best rating per lift logged inside the challenge. */
  best: Record<string, number>;
  rankUps: number; value: number; review: boolean; updatedAt: number;
}
export interface WorkoutLift { exerciseId: string; score: number; rankUp: boolean; held: boolean; review: boolean }

/** Folds one rated workout into an entry. Pure: returns the new entry, or null when nothing counts. */
export function applyWorkout(c: StrengthChallenge, e: ChallengeEntry, lifts: WorkoutLift[], at: number): ChallengeEntry | null {
  if (at < c.startAt || at > c.endAt || at < e.joinedAt) return null;
  const counted = lifts.filter((l) => !l.held && l.score > 0 && (c.type === 'rankups' || (c.type === 'three_lift' ? THREE_LIFTS.includes(l.exerciseId) : l.exerciseId === c.exerciseId)));
  if (!counted.length) return null;
  const next: ChallengeEntry = { ...e, best: { ...e.best }, baseline: { ...e.baseline }, updatedAt: at, review: e.review || counted.some((l) => l.review) };
  for (const l of counted) {
    if (next.baseline[l.exerciseId] === undefined) next.baseline[l.exerciseId] = l.score; // first rating inside the challenge
    next.best[l.exerciseId] = Math.max(next.best[l.exerciseId] ?? 0, l.score);
    if (l.rankUp) next.rankUps++;
  }
  next.value = challengeValue(c, next);
  return next;
}

export function challengeValue(c: StrengthChallenge, e: Pick<ChallengeEntry, 'baseline' | 'best' | 'rankUps'>): number {
  if (c.type === 'rankups') return e.rankUps;
  if (c.type === 'three_lift') return THREE_LIFTS.every((k) => e.best[k]) ? THREE_LIFTS.reduce((s, k) => s + e.best[k], 0) : 0;
  const k = c.exerciseId ?? '';
  if (c.type === 'highest') return e.best[k] ?? 0;
  return Math.max(0, (e.best[k] ?? 0) - (e.baseline[k] ?? e.best[k] ?? 0));
}

export const challengeState = (c: Pick<StrengthChallenge, 'startAt' | 'endAt'>, now: number) => (now < c.startAt ? 'upcoming' : now > c.endAt ? 'ended' : 'live');

/** Problems with a challenge an admin or trainer is about to create. Empty when valid. */
export function validateChallenge(c: { title?: unknown; type?: unknown; exerciseId?: unknown; startAt?: unknown; endAt?: unknown }, lifts: string[]): string[] {
  const out: string[] = [];
  if (typeof c.title !== 'string' || c.title.trim().length < 3 || c.title.length > 60) out.push('Give it a title of 3 to 60 characters.');
  const t = CHALLENGE_TYPES[c.type as ChallengeType];
  if (!t) out.push('Choose a challenge type.');
  else if (t.needsLift && !lifts.includes(String(c.exerciseId))) out.push('Choose a ranked lift.');
  const s = Number(c.startAt), e = Number(c.endAt);
  if (!(s > 0) || !(e > s)) out.push('The end must be after the start.');
  else if (e - s > 100 * 86400000) out.push('A challenge can run for at most 100 days.');
  else if (e - s < 86400000) out.push('A challenge must run for at least a day.');
  return out;
}

/** Updates every live challenge the member has joined with a just-rated workout. */
export async function updateChallenges(db: Firestore, uid: string, joined: string[], lifts: WorkoutLift[], at: number): Promise<void> {
  for (const id of joined.slice(0, 20)) {
    const ref = db.collection('strengthChallenges').doc(id);
    const [cs, es] = await Promise.all([ref.get(), ref.collection('entries').doc(uid).get()]);
    if (!cs.exists || !es.exists) continue;
    const next = applyWorkout({ ...(cs.data() as StrengthChallenge), id }, es.data() as ChallengeEntry, lifts, at);
    if (next) await es.ref.set(next);
  }
}

/** Standings, best first. Entries under review and those with nothing scored are left out. */
export async function standings(db: Firestore, id: string, top = 50): Promise<ChallengeEntry[]> {
  const snap = await db.collection('strengthChallenges').doc(id).collection('entries').orderBy('value', 'desc').limit(top + 20).get();
  return snap.docs.map((d) => d.data() as ChallengeEntry).filter((e) => !e.review && e.value > 0).slice(0, top);
}
