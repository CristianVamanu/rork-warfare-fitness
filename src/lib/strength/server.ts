import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { DEFAULT_STRENGTH_CONFIG, type StrengthConfig, type StrengthSex, type LoggedSet, matchExercise, qualifyingSets, scoreSet, overallIndex, bwBand, rankIndex, validateConfig } from './engine';
import { earnedAchievements, weekKey, STRENGTH_ACHIEVEMENTS } from './achievements';
import { sendPushToUsers } from '../pushSend';
import { updateChallenges } from './challenges';

/**
 * Server side of Warfare Strength Ranks. Every rating is computed here from
 * the member's own profile (bodyweight, sex), never taken from the browser.
 *
 * Collections (none has a firestore.rules match, so only this code reads or writes them):
 *   strengthConfig/current            the published scoring config
 *   strengthConfigVersions/{version}  every config ever published
 *   strengthEvents/{eventId}          one per scored workout: makes scoring idempotent
 *   strengthSets/{eventId_e_s}        every qualifying set with its rating and config version (never rewritten)
 *   strengthRatings/{uid_exercise}    a member's best and latest rating per lift, plus recent history
 *   strengthProfiles/{uid}            overall index, counts, achievements, privacy, country
 *   strengthBoards/{board}/entries/{uid}  leaderboard rows; one board per lift and filter combination
 *   strengthFlags/{id}                records held for review
 *   strengthStats/global              running totals for the admin overview
 */

let cached: { at: number; cfg: StrengthConfig } | null = null;
export async function getStrengthConfig(db: Firestore, fresh = false): Promise<StrengthConfig> {
  if (!fresh && cached && Date.now() - cached.at < 60_000) return cached.cfg;
  let cfg = DEFAULT_STRENGTH_CONFIG;
  try {
    const snap = await db.collection('strengthConfig').doc('current').get();
    const saved = snap.data()?.config as StrengthConfig | undefined;
    if (saved && validateConfig(saved).length === 0) cfg = saved;
  } catch { /* fall back to the built-in config */ }
  cached = { at: Date.now(), cfg };
  return cfg;
}
export const clearStrengthConfigCache = () => { cached = null; };

export interface StrengthProfile {
  uid: string; name: string; photo: string | null; country: string | null; sex: StrengthSex | null; band: string | null;
  public: boolean; notify: { rankUp: boolean; near: boolean };
  bests: Record<string, number>; overall: number | null; rankUps: number; prs: number; sets: number; weeks: string[];
  achievements: Record<string, number>; showcase: string[];
  /** Members who accepted each other's invite. Friends see each other's ratings. */
  friends: string[]; friendCode: string | null;
  /** Ids of strength challenges joined, and badges won in them. */
  challenges: string[]; challengeBadges: Array<{ id: string; title: string; place: number; at: number }>;
}
const emptyProfile = (uid: string): StrengthProfile => ({ uid, name: 'Member', photo: null, country: null, sex: null, band: null, public: false, notify: { rankUp: true, near: true }, bests: {}, overall: null, rankUps: 0, prs: 0, sets: 0, weeks: [], achievements: {}, showcase: [], friends: [], friendCode: null, challenges: [], challengeBadges: [] });

export async function readProfile(db: Firestore, uid: string): Promise<StrengthProfile> {
  const snap = await db.collection('strengthProfiles').doc(uid).get();
  return { ...emptyProfile(uid), ...(snap.data() as Partial<StrengthProfile> | undefined) };
}

/** Every filter combination a rating can be listed under: all, by sex, by country, by bodyweight band, and their mixes. */
export function boardFacets(p: { sex: string | null; country: string | null; band: string | null }): string[] {
  const parts: Array<[string, string | null]> = [['s', p.sex], ['c', p.country], ['b', p.band]];
  const out: string[] = [];
  for (let mask = 0; mask < 8; mask++) {
    const sel = parts.filter((_, i) => mask & (1 << i));
    if (sel.some(([, v]) => !v)) continue;
    out.push(sel.length ? sel.map(([k, v]) => `${k}:${v}`).join('|') : 'all');
  }
  return out;
}
export const boardId = (exerciseId: string, facet: string) => `${exerciseId}__${facet}`;

/** Writes (or removes) a member's rows for one lift on every board they belong to. */
async function syncBoards(db: Firestore, p: StrengthProfile, exerciseId: string, row: { score: number; e1rmKg: number | null; at: number } | null, prevFacets: string[] | null, hidden: boolean) {
  const facets = boardFacets(p);
  const batch = db.batch();
  for (const f of new Set([...(prevFacets ?? []), ...facets])) {
    const ref = db.collection('strengthBoards').doc(boardId(exerciseId, f)).collection('entries').doc(p.uid);
    if (!row || hidden || !p.public || !facets.includes(f)) batch.delete(ref);
    else batch.set(ref, { uid: p.uid, name: p.name, photo: p.photo, country: p.country, score: row.score, e1rmKg: row.e1rmKg, at: row.at });
  }
  await batch.commit();
  return facets;
}

/** Rebuilds all of a member's board rows: after a privacy, country, name or bodyweight-band change. */
export async function rebuildUserBoards(db: Firestore, p: StrengthProfile) {
  const ratings = await db.collection('strengthRatings').where('uid', '==', p.uid).get();
  for (const d of ratings.docs) {
    const r = d.data();
    const facets = await syncBoards(db, p, r.exerciseId, r.best ? { score: r.best.score, e1rmKg: r.best.e1rmKg ?? null, at: r.best.at } : null, r.facets ?? null, !!r.review || !!r.suspended);
    await d.ref.update({ facets });
  }
  const o = await db.collection('strengthRatings').doc(`${p.uid}_overall`).get();
  if (!o.exists && p.overall) await db.collection('strengthRatings').doc(`${p.uid}_overall`).set({ uid: p.uid, exerciseId: 'overall', best: { score: p.overall, e1rmKg: null, at: Date.now() }, facets: await syncBoards(db, p, 'overall', { score: p.overall, e1rmKg: null, at: Date.now() }, null, false) });
}

export interface ExerciseResult {
  exerciseId: string; name: string; score: number; rank: number; rankName: string; prevBest: number | null; prevRank: number | null;
  isPr: boolean; rankUp: boolean; toNext: number; nextRankName: string | null; e1rmKg: number | null; held: boolean;
}
export interface WorkoutScore {
  results: ExerciseResult[];
  /** Why nothing could be rated, when a ranked lift was logged but the profile is incomplete. */
  needs: Array<'sex' | 'bodyweight'>;
  newAchievements: string[];
  overall: number | null;
}

interface LoggedExercise { name?: unknown; sets?: LoggedSet[] }

export async function scoreWorkout(db: Firestore, uid: string, input: { eventId: string; exercises: LoggedExercise[]; unit: 'kg' | 'lbs'; finishedAt?: number }): Promise<WorkoutScore> {
  const eventRef = db.collection('strengthEvents').doc(input.eventId);
  const done = await eventRef.get();
  if (done.exists) {
    if (done.data()?.uid !== uid) throw new Error('forbidden');
    return done.data()?.result as WorkoutScore;
  }
  const [cfg, userSnap, profile0] = await Promise.all([getStrengthConfig(db), db.collection('users').doc(uid).get(), readProfile(db, uid)]);
  const u = userSnap.data() ?? {};
  const sexRaw = u.sex ?? u.onboarding?.sex;
  const sex: StrengthSex | undefined = sexRaw === 'male' || sexRaw === 'female' ? sexRaw : undefined;
  const bw = typeof u.currentWeightKg === 'number' && u.currentWeightKg > 0 ? u.currentWeightKg : (typeof u.weightGoal?.startWeightKg === 'number' ? u.weightGoal.startWeightKg : undefined);
  const at = Math.min(Date.now(), input.finishedAt && input.finishedAt > 0 ? input.finishedAt : Date.now());
  const profile: StrengthProfile = { ...profile0, name: String(u.displayName || profile0.name).slice(0, 40), photo: typeof u.photoURL === 'string' ? u.photoURL : null, sex: sex ?? null, band: bw ? bwBand(bw) : null };
  const bandChanged = profile.band !== profile0.band || profile.sex !== profile0.sex || profile.name !== profile0.name || profile.photo !== profile0.photo;

  const results: ExerciseResult[] = [];
  const needs = new Set<'sex' | 'bodyweight'>();
  const batch = db.batch();
  let setsWritten = 0;
  const statInc: Record<string, FirebaseFirestore.FieldValue> = {};

  // Best qualifying set per ranked lift in this workout.
  const byExercise = new Map<string, { name: string; best: { score: number; e1rmKg: number | null; weightKg: number; reps: number; implausible: boolean } }>();
  input.exercises.slice(0, 40).forEach((ex, ei) => {
    const model = matchExercise(ex.name, cfg);
    if (!model || !Array.isArray(ex.sets)) return;
    for (const s of qualifyingSets(model, ex.sets.slice(0, 30), input.unit, cfg)) {
      const r = scoreSet(model, sex, bw, s, cfg);
      if (!r.ok) { if (r.reason === 'missing_sex') needs.add('sex'); if (r.reason === 'missing_bodyweight') needs.add('bodyweight'); continue; }
      batch.set(db.collection('strengthSets').doc(`${input.eventId}_${ei}_${s.index}`), {
        uid, exerciseId: model.id, bodyweightKg: bw ?? null, sex, weightKg: Math.round(s.weightKg * 100) / 100, reps: s.reps, rir: s.rir ?? null,
        equipment: model.category, at, e1rmKg: r.e1rmKg, score: r.score, rank: r.rank, version: r.version, held: r.implausible, eventId: input.eventId,
      });
      setsWritten++;
      statInc[`sets.${model.id}`] = FieldValue.increment(1);
      const cur = byExercise.get(model.id);
      // An implausible set is stored (held) but never becomes the member's rating.
      if (!r.implausible && (!cur || r.score > cur.best.score)) byExercise.set(model.id, { name: model.name, best: { score: r.score, e1rmKg: r.e1rmKg, weightKg: s.weightKg, reps: s.reps, implausible: false } });
      if (r.implausible) {
        batch.set(db.collection('strengthFlags').doc(`${input.eventId}_${ei}_${s.index}`), { uid, name: profile.name, exerciseId: model.id, kind: 'implausible', detail: `${Math.round(s.weightKg)} kg x ${s.reps} at ${bw ?? '?'} kg bodyweight`, score: r.score, at, resolved: false });
        if (!byExercise.has(model.id)) byExercise.set(model.id, { name: model.name, best: { score: 0, e1rmKg: null, weightKg: s.weightKg, reps: s.reps, implausible: true } });
      }
    }
  });

  let rankUps = 0, prs = 0;
  const reviewById: Record<string, boolean> = {};
  const bests = { ...profile.bests };
  const ratingWrites: Array<() => Promise<void>> = [];
  for (const [exerciseId, { name, best }] of byExercise) {
    if (best.implausible) { results.push({ exerciseId, name, score: 0, rank: 0, rankName: cfg.ranks[0].name, prevBest: bests[exerciseId] ?? null, prevRank: null, isPr: false, rankUp: false, toNext: 0, nextRankName: null, e1rmKg: null, held: true }); continue; }
    const ref = db.collection('strengthRatings').doc(`${uid}_${exerciseId}`);
    const snap = await ref.get();
    const prev = snap.data();
    const prevBest: number | null = prev?.best?.score ?? null;
    const prevRank = prevBest === null ? null : rankIndex(prevBest, cfg.ranks);
    const rank = rankIndex(best.score, cfg.ranks);
    const isPr = prevBest !== null && best.score > prevBest;
    const rankUp = prevRank !== null && rank > prevRank;
    // A very large jump over an established rating is held off the boards until an admin looks.
    const jump = prevBest !== null && (prev?.count ?? 0) >= 3 && best.score - prevBest > 250;
    if (jump) batch.set(db.collection('strengthFlags').doc(`${input.eventId}_${exerciseId}_jump`), { uid, name: profile.name, exerciseId, kind: 'jump', detail: `${prevBest} to ${best.score} in one workout`, score: best.score, at, resolved: false });
    if (isPr) prs++;
    if (rankUp) rankUps++;
    const point = { at, score: best.score, e1rmKg: best.e1rmKg, bodyweightKg: bw ?? null, version: cfg.version };
    const history = [...((prev?.history as typeof point[] | undefined) ?? []), point].slice(-40);
    reviewById[exerciseId] = !!prev?.review || jump;
    const isBest = prevBest === null || best.score > prevBest;
    const bestRow = isBest ? { score: best.score, e1rmKg: best.e1rmKg, weightKg: Math.round(best.weightKg * 10) / 10, reps: best.reps, bodyweightKg: bw ?? null, at, version: cfg.version } : prev!.best;
    if (isBest) bests[exerciseId] = best.score;
    const review = !!prev?.review || jump;
    ratingWrites.push(async () => {
      const facets = isBest || bandChanged || jump ? await syncBoards(db, profile, exerciseId, { score: bestRow.score, e1rmKg: bestRow.e1rmKg ?? null, at: bestRow.at }, prev?.facets ?? null, review || !!prev?.suspended) : (prev?.facets ?? []);
      await ref.set({ uid, exerciseId, best: bestRow, last: { ...point, weightKg: Math.round(best.weightKg * 10) / 10, reps: best.reps, version: cfg.version }, history, count: (prev?.count ?? 0) + 1, review, suspended: !!prev?.suspended, facets, updatedAt: at }, { merge: true });
    });
    if (prevBest === null) statInc[`lifters.${exerciseId}`] = FieldValue.increment(1);
    const next = cfg.ranks[rank + 1];
    results.push({ exerciseId, name, score: best.score, rank, rankName: cfg.ranks[rank].name, prevBest, prevRank, isPr, rankUp, toNext: next ? Math.max(0, next.min - best.score) : 0, nextRankName: next?.name ?? null, e1rmKg: best.e1rmKg, held: false });
  }

  const overall = overallIndex(bests, cfg);
  const weeks = setsWritten ? Array.from(new Set([...profile.weeks, weekKey(new Date(at))])).slice(-12) : profile.weeks;
  const next: StrengthProfile = { ...profile, bests, overall, rankUps: profile.rankUps + rankUps, prs: profile.prs + prs, sets: profile.sets + setsWritten, weeks };
  const newAchievements = earnedAchievements(next, cfg).filter((id) => !next.achievements[id]);
  for (const id of newAchievements) next.achievements = { ...next.achievements, [id]: at };

  const result: WorkoutScore = { results: results.sort((a, b) => Number(b.rankUp) - Number(a.rankUp) || b.score - a.score), needs: results.length ? [] : Array.from(needs), newAchievements, overall };
  if (setsWritten || bandChanged) batch.set(db.collection('strengthProfiles').doc(uid), next, { merge: true });
  batch.set(eventRef, { uid, at, result });
  if (Object.keys(statInc).length) batch.set(db.collection('strengthStats').doc('global'), { ...unflatten(statInc), updatedAt: at }, { merge: true });
  await batch.commit();
  for (const w of ratingWrites) await w();

  if (overall !== null && overall !== profile.overall) {
    const oref = db.collection('strengthRatings').doc(`${uid}_overall`);
    const o = await oref.get();
    const facets = await syncBoards(db, next, 'overall', { score: overall, e1rmKg: null, at }, o.data()?.facets ?? null, false);
    await oref.set({ uid, exerciseId: 'overall', best: { score: overall, e1rmKg: null, at, version: cfg.version }, facets, updatedAt: at }, { merge: true });
  }
  if (bandChanged && profile0.sets > 0) await rebuildUserBoards(db, next).catch(() => {});

  if (next.challenges.length && result.results.length) {
    await updateChallenges(db, uid, next.challenges, result.results.map((r) => ({ exerciseId: r.exerciseId, score: r.score, rankUp: r.rankUp, held: r.held, review: !!reviewById[r.exerciseId] })), at).catch((e) => console.error('[strength] challenge update failed', e));
  }

  // Notifications: a rank-up always; "close to the next rank" once per rank.
  const notes: Array<{ title: string; body: string; url: string }> = [];
  for (const r of result.results) {
    if (r.rankUp && next.notify.rankUp) notes.push({ title: 'NEW RANK UNLOCKED', body: `You've reached ${r.rankName} in ${r.name}.`, url: `/strength/${r.exerciseId}` });
    else if (!r.held && r.nextRankName && r.toNext > 0 && r.toNext <= 10 && r.isPr && next.notify.near) notes.push({ title: `${r.toNext} POINTS TO ${r.nextRankName.toUpperCase()}`, body: `Your ${r.name} is getting close.`, url: `/strength/${r.exerciseId}` });
  }
  for (const n of notes.slice(0, 3)) {
    await db.collection('notifications').add({ userId: uid, title: n.title, body: n.body, type: 'auto_milestone', read: false, createdAt: FieldValue.serverTimestamp(), actionLabel: 'View', actionUrl: n.url }).catch(() => {});
    await sendPushToUsers(db, [uid], { title: n.title, body: n.body, url: n.url }).catch(() => {});
  }
  return result;
}

function unflatten(flat: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const [k, v] of Object.entries(flat)) { const [a, b] = k.split('.'); (out[a] ??= {})[b] = v; }
  return out;
}

export interface BoardRow { uid: string; name: string; photo: string | null; country: string | null; score: number; e1rmKg: number | null; position: number }

/** One page of a board, best first. Never reads more than the page. */
export async function readBoard(db: Firestore, exerciseId: string, facet: string, pageSize: number, after?: string): Promise<{ rows: BoardRow[]; next: string | null }> {
  const col = db.collection('strengthBoards').doc(boardId(exerciseId, facet)).collection('entries');
  let q = col.orderBy('score', 'desc').limit(pageSize + 1);
  let offset = 0;
  if (after) {
    const [uid, off] = after.split(':');
    const cur = await col.doc(uid).get();
    if (cur.exists) { q = col.orderBy('score', 'desc').startAfter(cur).limit(pageSize + 1); offset = Number(off) || 0; }
  }
  const snap = await q.get();
  const docs = snap.docs.slice(0, pageSize);
  const rows = docs.map((d, i) => { const x = d.data(); return { uid: d.id, name: x.name ?? 'Member', photo: x.photo ?? null, country: x.country ?? null, score: x.score ?? 0, e1rmKg: x.e1rmKg ?? null, position: offset + i + 1 }; });
  return { rows, next: snap.docs.length > pageSize && rows.length ? `${rows[rows.length - 1].uid}:${offset + rows.length}` : null };
}

/** The member's own place on a board (1 = top), or null when they are not on it. */
export async function boardPosition(db: Firestore, exerciseId: string, facet: string, uid: string): Promise<{ position: number; total: number } | null> {
  const col = db.collection('strengthBoards').doc(boardId(exerciseId, facet)).collection('entries');
  const me = await col.doc(uid).get();
  if (!me.exists) return null;
  const [above, total] = await Promise.all([col.where('score', '>', me.data()!.score).count().get(), col.count().get()]);
  return { position: above.data().count + 1, total: total.data().count };
}

export { STRENGTH_ACHIEVEMENTS };
