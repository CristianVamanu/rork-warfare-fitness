import { describe, it, expect } from 'vitest';
import { cardFor, pickMyChallenge } from './myChallenge';
import type { Challenge, ChallengeEntry } from '@/types';

const daily = { id: 'abs', title: '30-Day Abs', kind: 'daily', days: 30, tasks: [{ id: 't', name: 'Sit-ups', start: 10, end: 40 }] } as unknown as Challenge;
const oneOff = { id: 'ruck', title: '10k Ruck', resultType: 'time' } as unknown as Challenge;
const entry = (over: Partial<ChallengeEntry>) => ({ id: 'u', challengeId: 'x', userId: 'u', displayName: 'A', status: 'entered', enteredAt: '2026-12-01T00:00:00Z', ...over }) as ChallengeEntry;

describe('the member\'s challenge on Home', () => {
  it('is nothing when they have not joined', () => {
    expect(cardFor(daily, null, '2026-12-05')).toBeNull();
    expect(pickMyChallenge([{ challenge: daily, entry: null }], '2026-12-05')).toBeNull();
  });
  it('a daily run says which day it is and whether today is done', () => {
    const open = cardFor(daily, entry({ daily: { startedOn: '2026-12-01', log: { 1: { date: '2026-12-01', done: { t: 10 } }, 2: { date: '2026-12-02', done: { t: 11 } }, 3: { date: '2026-12-03', done: { t: 12 } }, 4: { date: '2026-12-04', done: { t: 13 } } } } as never }), '2026-12-05')!;
    expect(open.line).toBe("Day 5 of 30. Today's pack is waiting.");
    expect(open.foot).toBe('Continue');
    expect(open.progress).toBeCloseTo(4 / 30);
    const done = cardFor(daily, entry({ daily: { startedOn: '2026-12-05', log: { 1: { date: '2026-12-05', done: { t: 10 } } } } as never }), '2026-12-05')!;
    expect(done.line).toBe('Day 1 of 30 done. Back tomorrow.');
    expect(done.foot).toBe('Done today');
  });
  it('a one-off says what is next, and drops off once it is finished', () => {
    expect(cardFor(oneOff, entry({ status: 'entered' }), '2026-12-05')!.foot).toBe('Post result');
    expect(cardFor(oneOff, entry({ status: 'submitted' }), '2026-12-05')!.foot).toBe('Submitted');
    expect(cardFor(oneOff, entry({ status: 'verified' }), '2026-12-05')).toBeNull();
  });
  it('prefers the featured challenge when they are in it, otherwise the newest one joined', () => {
    const rows = [
      { challenge: oneOff, entry: entry({ enteredAt: '2026-12-04T00:00:00Z' }) },
      { challenge: daily, entry: entry({ enteredAt: '2026-12-01T00:00:00Z', daily: { startedOn: '2026-12-01', log: {} } as never }) },
    ];
    expect(pickMyChallenge(rows, '2026-12-01')!.id).toBe('ruck');
    expect(pickMyChallenge(rows, '2026-12-01', 'abs')!.id).toBe('abs');
  });
});
