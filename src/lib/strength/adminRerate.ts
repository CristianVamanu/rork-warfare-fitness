import { FieldPath, type Firestore, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { readProfile, rebuildUserBoards } from './server';
import { scoreSet, rankIndex, overallIndex, type StrengthConfig } from './engine';

/**
 * Admin-side reads and re-rating for Strength Ranks, with no ceiling on the
 * member base.
 *
 * These used to read `strengthRatings.limit(3000)`. A member has one rating
 * per lift they log, so a few hundred active lifters passed that, and from
 * then on the overview described only part of the base and, worse, a newly
 * published standard re-rated only the first 3,000 ratings and left the rest
 * on the old one. Everything here pages through the whole collection, and
 * the re-rate runs in resumable chunks so it finishes whatever the size.
 */

const PAGE = 1000;

/** Every document of a collection, a page at a time, in document-id order. */
async function* pages(db: Firestore, collection: string, size = PAGE): AsyncGenerator<QueryDocumentSnapshot[]> {
  let last: QueryDocumentSnapshot | null = null;
  for (;;) {
    let q = db.collection(collection).orderBy(FieldPath.documentId()).limit(size);
    if (last) q = q.startAfter(last);
    const snap = await q.get();
    if (!snap.docs.length) return;
    yield snap.docs;
    if (snap.docs.length < size) return;
    last = snap.docs[snap.docs.length - 1];
  }
}

export interface RatingsOverview { distribution: number[]; perLift: Record<string, { lifters: number; scores: number[]; bw: number[] }>; ratings: number }

/** Rank distribution and per-lift score spread across every current rating. */
export async function ratingsOverview(db: Firestore, cfg: StrengthConfig): Promise<RatingsOverview> {
  const distribution = new Array(cfg.ranks.length).fill(0);
  const perLift: RatingsOverview['perLift'] = {};
  let ratings = 0;
  for await (const docs of pages(db, 'strengthRatings')) for (const d of docs) {
    const r = d.data();
    if (r.exerciseId === 'overall' || !r.best) continue;
    ratings++;
    distribution[rankIndex(r.best.score, cfg.ranks)]++;
    const p = (perLift[r.exerciseId] ??= { lifters: 0, scores: [], bw: [] });
    p.lifters++; p.scores.push(r.best.score); if (r.best.bodyweightKg) p.bw.push(r.best.bodyweightKg);
  }
  return { distribution, perLift, ratings };
}

type Best = { score: number; weightKg?: number; reps?: number; bodyweightKg?: number; version?: number | null };
const rescore = (cfg: StrengthConfig, exerciseId: string, sex: 'male' | 'female', best: Best): number => {
  const model = cfg.exercises[exerciseId];
  const res = model ? scoreSet(model, sex, best.bodyweightKg ?? undefined, { weightKg: best.weightKg ?? 0, reps: best.reps ?? 1 }, cfg) : null;
  return res && res.ok ? res.score : best.score;
};

export interface RerateTotals { ratings: number; changed: number; before: number[]; after: number[]; truncated: boolean }

/** What every current rating would become under a config. Writes nothing. */
export async function previewRerate(db: Firestore, cfg: StrengthConfig): Promise<RerateTotals> {
  const female = new Set<string>();
  for await (const docs of pages(db, 'strengthProfiles')) for (const d of docs) if (d.data().sex === 'female') female.add(d.id);
  const before = new Array(cfg.ranks.length).fill(0), after = new Array(cfg.ranks.length).fill(0);
  let ratings = 0, changed = 0;
  for await (const docs of pages(db, 'strengthRatings')) for (const d of docs) {
    const r = d.data();
    if (r.exerciseId === 'overall' || !r.best) continue;
    ratings++;
    before[Math.min(before.length - 1, rankIndex(r.best.score, cfg.ranks))]++;
    const score = rescore(cfg, r.exerciseId, female.has(r.uid) ? 'female' : 'male', r.best);
    after[rankIndex(score, cfg.ranks)]++;
    if (score !== r.best.score) changed++;
  }
  return { ratings, changed, before, after, truncated: false };
}

export interface RerateChunk { cursor: string | null; users: number; ratings: number; changed: number }

/**
 * Re-rates members under a config, starting after `after` (a member id) and
 * stopping at the time budget. Returns the id to continue from, or null when
 * every member is done. Safe to run again from any cursor: a rating already
 * on the new score is left as it is.
 */
export async function rerateChunk(db: Firestore, cfg: StrengthConfig, after: string | null, opts: { budgetMs?: number; pageSize?: number } = {}): Promise<RerateChunk> {
  const started = Date.now(), budget = opts.budgetMs ?? 20_000, size = opts.pageSize ?? 100;
  let cursor = after, users = 0, ratings = 0, changed = 0;
  for (;;) {
    let q = db.collection('strengthProfiles').orderBy(FieldPath.documentId()).limit(size);
    if (cursor) q = q.startAfter(cursor);
    const snap = await q.get();
    if (!snap.docs.length) return { cursor: null, users, ratings, changed };
    for (const p of snap.docs) {
      const uid = p.id;
      const sex = p.data().sex === 'female' ? 'female' : 'male';
      const rs = await db.collection('strengthRatings').where('uid', '==', uid).get();
      const bests: Record<string, number> = {};
      let moved = false;
      for (const d of rs.docs) {
        const r = d.data();
        if (r.exerciseId === 'overall' || !r.best) continue;
        ratings++;
        const score = rescore(cfg, r.exerciseId, sex, r.best);
        bests[r.exerciseId] = score;
        if (score !== r.best.score) {
          changed++; moved = true;
          await d.ref.update({ best: { ...r.best, score, version: cfg.version, previous: { score: r.best.score, version: r.best.version ?? null } } });
        }
      }
      if (Object.keys(bests).length) {
        const profile = await readProfile(db, uid);
        const next = { ...profile, bests: { ...profile.bests, ...bests } };
        next.overall = overallIndex(next.bests, cfg);
        // Nothing moved and the overall is the same: boards already hold these scores.
        if (moved || next.overall !== profile.overall) {
          await db.collection('strengthProfiles').doc(uid).set({ bests: next.bests, overall: next.overall }, { merge: true });
          if (next.overall) await db.collection('strengthRatings').doc(`${uid}_overall`).set({ uid, exerciseId: 'overall', best: { score: next.overall, e1rmKg: null, at: Date.now(), version: cfg.version } }, { merge: true });
          await rebuildUserBoards(db, next);
        }
      }
      users++; cursor = uid;
      if (Date.now() - started > budget) return { cursor, users, ratings, changed };
    }
    if (snap.docs.length < size) return { cursor: null, users, ratings, changed };
  }
}

export interface RerateState { version: number; cursor: string | null; done: boolean; users: number; ratings: number; changed: number; updatedAt: number }
const stateRef = (db: Firestore) => db.collection('strengthConfig').doc('rerate');

export async function readRerateState(db: Firestore): Promise<RerateState | null> {
  return ((await stateRef(db).get()).data() as RerateState | undefined) ?? null;
}

/**
 * One step of the re-rate for the published config, continuing from wherever
 * the stored state says. `fresh` starts over (a new version was just
 * published). The state is stored so a run cut short — a closed tab, a
 * timeout, a deploy — is visible in the admin and can be resumed.
 */
export async function stepRerate(db: Firestore, cfg: StrengthConfig, fresh: boolean, budgetMs?: number): Promise<RerateState> {
  const prev = fresh ? null : await readRerateState(db);
  const base: RerateState = prev && prev.version === cfg.version ? prev : { version: cfg.version, cursor: null, done: false, users: 0, ratings: 0, changed: 0, updatedAt: Date.now() };
  if (base.done) return base;
  if (fresh || !prev || prev.version !== cfg.version) await stateRef(db).set(base);
  const c = await rerateChunk(db, cfg, base.cursor, { budgetMs });
  const next: RerateState = { version: cfg.version, cursor: c.cursor, done: c.cursor === null, users: base.users + c.users, ratings: base.ratings + c.ratings, changed: base.changed + c.changed, updatedAt: Date.now() };
  await stateRef(db).set(next);
  return next;
}
