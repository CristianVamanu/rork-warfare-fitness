/**
 * The challenge a member is in, as the Home card shows it.
 *
 * Home used to show only the challenge the admin featured, under "Today's
 * challenge", whether or not the member had joined anything: someone five
 * days into a challenge saw the same invitation as someone who had never
 * opened one, with no line about their own run. Pure function, unit-tested;
 * the hook that feeds it is in components/dashboard/useMyChallenge.
 */
import { dailyView, totalDays } from './challengeDaily';
import type { Challenge, ChallengeEntry } from '@/types';

export interface MyChallengeCard {
  id: string;
  title: string;
  /** What to do next, in a few words. */
  line: string;
  /** Short status for the foot of the card. */
  foot: string;
  /** 0–1, how far through; null when the challenge has no day count. */
  progress: number | null;
}

const ms = (v: unknown): number => {
  const t = v as { toMillis?: () => number } | string | undefined | null;
  if (t && typeof t === 'object' && typeof t.toMillis === 'function') return t.toMillis();
  const d = typeof t === 'string' ? Date.parse(t) : NaN;
  return Number.isFinite(d) ? d : 0;
};

/** One challenge and the member's entry in it, as a card; null when it is not something still to do. */
export function cardFor(c: Challenge, e: ChallengeEntry | null | undefined, today: string): MyChallengeCard | null {
  if (!e) return null;
  if (c.kind === 'daily') {
    const v = dailyView(c, e.daily, today), total = totalDays(c);
    if (v.state === 'none' || v.state === 'complete') return null;
    if (v.state === 'failed') return { id: c.id, title: c.title, line: 'Run over. Day 1 is waiting when you are.', foot: 'Start again', progress: v.doneCount / total };
    return {
      id: c.id, title: c.title,
      line: v.doneToday ? `Day ${v.day} of ${total} done. Back tomorrow.` : `Day ${v.day} of ${total}. Today's pack is waiting.`,
      foot: v.doneToday ? 'Done today' : 'Continue',
      progress: v.doneCount / total,
    };
  }
  if (e.status === 'entered') return { id: c.id, title: c.title, line: 'You are in. Do it, then post your result.', foot: 'Post result', progress: null };
  if (e.status === 'submitted') return { id: c.id, title: c.title, line: 'Result in. Waiting for review.', foot: 'Submitted', progress: null };
  return null;
}

/**
 * The member's challenge for Home: the featured one if they are in it,
 * otherwise the one they joined most recently. Null when they are in none.
 */
export function pickMyChallenge(rows: { challenge: Challenge; entry: ChallengeEntry | null }[], today: string, featuredId?: string | null): MyChallengeCard | null {
  const mine = rows
    .map((r) => ({ card: cardFor(r.challenge, r.entry, today), at: ms(r.entry?.enteredAt), featured: r.challenge.id === featuredId }))
    .filter((r): r is { card: MyChallengeCard; at: number; featured: boolean } => !!r.card);
  if (!mine.length) return null;
  mine.sort((a, b) => Number(b.featured) - Number(a.featured) || b.at - a.at);
  return mine[0].card;
}
