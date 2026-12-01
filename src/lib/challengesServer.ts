/**
 * Server-side pieces the challenge routes share: paying out a finish, and
 * putting a result card into the community channel. Admin SDK only.
 */
import { FieldValue, type Firestore, type Transaction, type DocumentReference, type DocumentData } from 'firebase-admin/firestore';
import { xpToPowerLevel } from '@/lib/xp';
import { packPrint } from '@/lib/challengePack';
import { DEFAULT_CHALLENGE_XP, type Challenge, type ChallengeCard, type PostMedia } from '@/types';

/** A carousel as a member sent it, reduced to what a post may hold. */
export function cleanMediaList(input: unknown, max = 6): PostMedia[] {
  if (!Array.isArray(input)) return [];
  const ok = (u: unknown): u is string => typeof u === 'string' && u.length <= 2000 && /^https:\/\//.test(u);
  const out: PostMedia[] = [];
  for (const m of input.slice(0, max)) {
    if (!m || typeof m !== 'object') continue;
    const { url, type, posterURL } = m as Record<string, unknown>;
    if (!ok(url) || (type !== 'image' && type !== 'video')) continue;
    out.push({ url, type, ...(ok(posterURL) ? { posterURL } : {}) });
  }
  return out;
}

/** Is a live challenge open for results right now? */
export function isOpen(c: DocumentData, now = Date.now()): boolean {
  if (c.status !== 'live') return false;
  const ms = (v: unknown) => (v as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
  const start = ms(c.startsAt), end = ms(c.endsAt);
  return !(start && start > now) && !(end && end < now);
}

/**
 * Marks a finish as counted inside the caller's transaction: XP, the
 * challenge badge, the tiered achievement and the challenge's finished
 * counter. The same payout the admin review route makes; here it runs the
 * moment a result is sent, for challenges that need no review.
 * All reads must already have happened: this only writes.
 */
export function payFinish(tx: Transaction, refs: { chRef: DocumentReference; userRef: DocumentReference }, challengeId: string, c: DocumentData, u: DocumentData, result: string | null, tier?: 'bronze' | 'silver' | 'gold' | null): { xp: number; newAchievements: string[] } {
  const xp = typeof c.xpReward === 'number' && c.xpReward >= 0 ? Math.min(c.xpReward, 5000) : DEFAULT_CHALLENGE_XP;
  const badges: { challengeId: string }[] = Array.isArray(u.challengeBadges) ? u.challengeBadges : [];
  const achievements: string[] = Array.isArray(u.achievements) ? u.achievements : [];
  const nextBadges = [...badges.filter((b) => b.challengeId !== challengeId), { challengeId, title: String(c.title ?? 'Challenge'), result, earnedAt: new Date(), ...(tier ? { tier } : {}) }];
  const n = nextBadges.length;
  const newAchievements = ([[1, 'challenge_1'], [5, 'challenge_5'], [10, 'challenge_10'], [25, 'challenge_25']] as const)
    .filter(([at, id]) => n >= at && !achievements.includes(id)).map(([, id]) => id as string);
  const totalXP = (Number(u.xp) || 0) + xp;
  tx.set(refs.userRef, {
    xp: totalXP,
    powerLevel: xpToPowerLevel(totalXP),
    challengeBadges: nextBadges,
    ...(newAchievements.length ? { achievements: FieldValue.arrayUnion(...newAchievements) } : {}),
  }, { merge: true });
  tx.update(refs.chRef, { verifiedCount: FieldValue.increment(1) });
  return { xp, newAchievements };
}

let channelCache: { id: string | null; at: number } | null = null;

/** The channel results go to: the one set on the challenge, else the
 *  channel whose name contains "challenge". Null when there is none. */
export async function resultChannelId(db: Firestore, c: DocumentData): Promise<string | null> {
  if (typeof c.postChannelId === 'string' && c.postChannelId) {
    const snap = await db.collection('channels').doc(c.postChannelId).get();
    if (snap.exists) return snap.id;
  }
  if (channelCache && Date.now() - channelCache.at < 5 * 60_000) return channelCache.id;
  const all = await db.collection('channels').get();
  const hit = all.docs.find((d) => /challenge/i.test(String(d.data().name ?? '')));
  channelCache = { id: hit?.id ?? null, at: Date.now() };
  return channelCache.id;
}

/** May this member post in channels at all? Banned or muted members may not. */
export function canPost(u: DocumentData, now = Date.now()): boolean {
  if (u.banned) return false;
  const mute = u.channelMute as { until?: { toMillis?: () => number } | null } | undefined;
  if (!mute) return true;
  const until = mute.until?.toMillis?.();
  return until != null && until < now;
}

/**
 * Posts a result card into the challenges channel as the member. Written
 * here rather than by the browser so the card on a post is always a real
 * result of a real entry. Returns the post id, or null when there is no
 * channel to post to or the member may not post.
 */
export async function postResultCard(db: Firestore, args: {
  challengeId: string; challenge: DocumentData; uid: string; user: DocumentData;
  line: string; sub?: string; verified?: boolean; note?: string; media?: PostMedia[];
  level?: ChallengeCard['level']; tier?: ChallengeCard['tier'];
}): Promise<string | null> {
  const { challengeId, challenge: c, uid, user: u } = args;
  if (!canPost(u)) return null;
  const channelId = await resultChannelId(db, c);
  if (!channelId) return null;
  const print = packPrint({ id: challengeId, ...(c as Omit<Challenge, 'id'>) });
  const card: ChallengeCard = {
    challengeId, title: String(c.title ?? 'Challenge').slice(0, 120), color: print.color, big: print.big,
    ...(print.mid ? { mid: print.mid } : {}), line: args.line.slice(0, 60),
    ...(args.sub ? { sub: args.sub.slice(0, 80) } : {}), ...(args.verified ? { verified: true } : {}),
    ...(args.level ? { level: args.level } : {}), ...(args.tier ? { tier: args.tier } : {}),
  };
  const media = args.media ?? [];
  const ref = db.collection('channels').doc(channelId).collection('posts').doc();
  await ref.set({
    channelId,
    userId: uid,
    userDisplayName: String(u.displayName || 'Athlete').slice(0, 80),
    ...(u.photoURL ? { userPhotoURL: String(u.photoURL) } : {}),
    ...(u.role === 'admin' ? { userIsAdmin: true } : {}),
    content: (args.note ?? '').slice(0, 2000),
    ...(media.length ? { media, imageURL: media[0].url, mediaType: media[0].type, ...(media[0].posterURL ? { posterURL: media[0].posterURL } : {}) } : {}),
    challengeCard: card,
    likes: [],
    replyCount: 0,
    replyTo: null,
    createdAt: FieldValue.serverTimestamp(),
  });
  await db.collection('channels').doc(channelId).update({ postCount: FieldValue.increment(1) }).catch(() => {});
  return ref.id;
}
