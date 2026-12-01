import { describe, it, expect } from 'vitest';
import { dailyView, logTask, taskTarget, taskRange, hasLevels, levelUpOffer, finishTier, levelUpDeadline, undoToday, dayComplete, formatTarget, totalDays, dailyReminder } from './challengeDaily';
import { packPrint } from './challengePack';
import type { ChallengeTask, DailyRecord } from '@/types';

const pushups: ChallengeTask = { id: 'p', title: 'Push-ups', color: 'gold', unit: 'reps', startMin: 20, startMax: 40, endMin: 80, endMax: 120 };
const water: ChallengeTask = { id: 'w', title: 'Drink 4 L', color: 'blue', unit: 'check' };
const read: ChallengeTask = { id: 'r', title: 'Read 10 pages', color: 'green', unit: 'check' };
const hard = { days: 75, restPasses: 0, taskMode: 'all' as const, tasks: [water, read] };
const one = { days: 90, restPasses: 2, taskMode: 'all' as const, tasks: [pushups] };
const rec = (startedOn: string, log: DailyRecord['log'] = {}): DailyRecord => ({ startedOn, log });

describe('daily challenge', () => {
  it('runs for whatever length the admin set', () => {
    expect(totalDays({ days: 90 })).toBe(90);
    expect(dailyView(one, rec('2026-01-01'), '2026-01-01').grid).toHaveLength(90);
    expect(totalDays({ days: 0 })).toBe(30);
  });

  it('is not started without a record', () => {
    expect(dailyView(hard, null, '2026-01-01').state).toBe('none');
  });

  it('counts a day only when every pack is done', () => {
    let r = rec('2026-01-01');
    const a = logTask(hard, r, '2026-01-01', 'w', 1);
    if ('error' in a) throw new Error(a.error);
    expect(a.view.doneToday).toBe(false);
    expect(a.view.doneTasks).toEqual(['w']);
    r = a.rec;
    const b = logTask(hard, r, '2026-01-01', 'r', 1);
    if ('error' in b) throw new Error(b.error);
    expect(b.view.doneToday).toBe(true);
    expect(b.view.doneCount).toBe(1);
  });

  it('in pick mode any one pack finishes the day', () => {
    const pick = { ...hard, taskMode: 'pick' as const };
    expect(dayComplete(pick, { w: 1 })).toBe(true);
    expect(dayComplete(hard, { w: 1 })).toBe(false);
  });

  it('fails a no-pass challenge on the first missed day', () => {
    const v = dailyView(hard, rec('2026-01-01'), '2026-01-02');
    expect(v.state).toBe('failed');
    expect(logTask(hard, rec('2026-01-01'), '2026-01-02', 'w', 1)).toHaveProperty('error');
  });

  it('forgives misses up to the rest passes', () => {
    const v = dailyView(one, rec('2026-01-01'), '2026-01-03');
    expect(v.state).toBe('active');
    expect(v.missed).toBe(2);
    expect(v.passesLeft).toBe(0);
    expect(dailyView(one, rec('2026-01-01'), '2026-01-04').state).toBe('failed');
  });

  it('is complete once the last day is done', () => {
    const short = { days: 2, restPasses: 0, taskMode: 'all' as const, tasks: [water] };
    const r = rec('2026-01-01', { '1': { date: '2026-01-01', done: { w: 1 } }, '2': { date: '2026-01-02', done: { w: 1 } } });
    expect(dailyView(short, r, '2026-01-02').state).toBe('complete');
    expect(dailyView(short, r, '2026-02-01').state).toBe('complete');
  });

  it('logging the same pack twice changes nothing', () => {
    const a = logTask(one, rec('2026-01-01'), '2026-01-01', 'p', 30);
    if ('error' in a) throw new Error(a.error);
    const b = logTask(one, a.rec, '2026-01-01', 'p', 999);
    if ('error' in b) throw new Error(b.error);
    expect(b.rec.log['1'].done.p).toBe(30);
  });
});

describe('pack targets', () => {
  it('stay inside the day range and climb over the challenge', () => {
    for (let i = 0; i < 40; i++) {
      const first = taskTarget(pushups, 1, 90, `u${i}`)!, last = taskTarget(pushups, 90, 90, `u${i}`)!;
      expect(first).toBeGreaterThanOrEqual(20); expect(first).toBeLessThanOrEqual(40);
      expect(last).toBeGreaterThanOrEqual(80); expect(last).toBeLessThanOrEqual(120);
    }
  });
  it('show the same number every time the pack is opened', () => {
    expect(taskTarget(pushups, 12, 90, 'me')).toBe(taskTarget(pushups, 12, 90, 'me'));
  });
  it('a tick-box task has no number', () => {
    expect(taskTarget(water, 3, 75, 'me')).toBeNull();
  });
  it('formats by unit', () => {
    expect(formatTarget({ unit: 'reps' }, 45)).toBe('45 reps');
    expect(formatTarget({ unit: 'seconds' }, 150)).toBe('2:30');
    expect(formatTarget({ unit: 'minutes' }, 20)).toBe('20 min');
  });
});

describe('pack print', () => {
  it('uses what the admin typed', () => {
    expect(packPrint({ id: 'a', title: 'X', pack: { color: 'red', big: '75', mid: 'days hard', small: '75 HARD' } })).toEqual({ color: 'red', big: '75', mid: 'days hard', small: '75 HARD' });
  });
  it('reads the number and the move out of the brief', () => {
    const p = packPrint({ id: 'a', title: 'Press-Up Cadence Test', brief: '60 press-ups in two minutes, down and up on the beep.' });
    expect(p.big).toBe('60'); expect(p.mid).toBe('press-ups'); expect(p.small).toBe('Challenge pack');
  });
  it('falls back to the title, and to the length for a daily challenge', () => {
    expect(packPrint({ id: 'a', title: 'Dead Hang' }).big).toBe('Dead Hang');
    const d = packPrint({ id: 'a', title: 'Push-up Ladder', kind: 'daily', days: 90 });
    expect(d.big).toBe('90'); expect(d.mid).toBe('days');
  });
  it('gives the same colour every time', () => {
    expect(packPrint({ id: 'abc', title: 'T' }).color).toBe(packPrint({ id: 'abc', title: 'T' }).color);
  });
});

describe('daily reminder', () => {
  const c = { ...hard, title: '75 Hard' };
  it('fires in the evening when today is still open', () => {
    const n = dailyReminder({ challenge: c, rec: rec('2026-01-01'), today: '2026-01-01', localHour: 18 });
    expect(n?.title).toContain('75 Hard');
    expect(n?.body).toContain('2 packs left');
    expect(n?.body).toContain('start again from day 1');
  });
  it('stays quiet at other hours, once sent, or when the day is done', () => {
    expect(dailyReminder({ challenge: c, rec: rec('2026-01-01'), today: '2026-01-01', localHour: 9 })).toBeNull();
    expect(dailyReminder({ challenge: c, rec: rec('2026-01-01'), today: '2026-01-01', localHour: 18, lastSent: '2026-01-01' })).toBeNull();
    const done = rec('2026-01-01', { '1': { date: '2026-01-01', done: { w: 1, r: 1 } } });
    expect(dailyReminder({ challenge: c, rec: done, today: '2026-01-01', localHour: 18 })).toBeNull();
  });
  it('says nothing for a run that is over or not started', () => {
    expect(dailyReminder({ challenge: c, rec: rec('2026-01-01'), today: '2026-01-05', localHour: 18 })).toBeNull();
    expect(dailyReminder({ challenge: c, rec: null, today: '2026-01-05', localHour: 18 })).toBeNull();
  });
  it('counts what is left', () => {
    const part = rec('2026-01-01', { '1': { date: '2026-01-01', done: { w: 1 } } });
    expect(dailyReminder({ challenge: c, rec: part, today: '2026-01-01', localHour: 18 })?.body).toContain('1 pack left');
  });
});

describe('a different pack each day', () => {
  const rot = { days: 30, restPasses: 0, taskMode: 'rotate' as const, tasks: [pushups, water, read] };
  it('asks for one pack, in turn', () => {
    expect(dailyView(rot, rec('2026-01-01'), '2026-01-01').state).toBe('active');
    const a = logTask(rot, rec('2026-01-01'), '2026-01-01', 'p', 30);
    if ('error' in a) throw new Error(a.error);
    expect(a.view.doneToday).toBe(true);
    // day 2 is the second pack, and only that one
    expect(logTask(rot, a.rec, '2026-01-02', 'p', 30)).toHaveProperty('error');
    const b = logTask(rot, a.rec, '2026-01-02', 'w', 1);
    if ('error' in b) throw new Error(b.error);
    expect(b.view.doneCount).toBe(2);
  });
  it('comes back round to the first pack', () => {
    expect(dayComplete(rot, { p: 30 }, 4)).toBe(true);
    expect(dayComplete(rot, { p: 30 }, 5)).toBe(false);
  });
});

describe('levels', () => {
  const hundred: ChallengeTask = { id: 'h', title: 'Push-ups', color: 'gold', unit: 'reps', startMin: 100, startMax: 100, endMin: 100, endMax: 100 };
  it('scale the numbers down for beginners and intermediates', () => {
    expect(taskTarget(hundred, 1, 75, 'me', 'advanced')).toBe(100);
    expect(taskTarget(hundred, 1, 75, 'me', 'intermediate')).toBe(55);
    expect(taskTarget(hundred, 1, 75, 'me', 'beginner')).toBe(25);
    expect(taskTarget(hundred, 1, 75, 'me')).toBe(100);
  });
  it('keep the climb', () => {
    const a = taskRange(pushups, 1, 90, 'beginner')!, b = taskRange(pushups, 90, 90, 'beginner')!;
    expect(b.min).toBeGreaterThan(a.min);
    expect(a.min).toBeGreaterThanOrEqual(1);
  });
  it('are only offered when there is a number to scale', () => {
    expect(hasLevels({ ...one, levels: true })).toBe(true);
    expect(hasLevels({ ...hard, levels: true })).toBe(false);
    expect(hasLevels(one)).toBe(false);
  });
  const lv = { ...one, levels: true };
  it('offer the next level after a week, up only', () => {
    expect(levelUpOffer(lv, { level: 'beginner' }, 7)).toBe(null);
    expect(levelUpOffer(lv, { level: 'beginner' }, 8)).toBe('intermediate');
    expect(levelUpOffer(lv, { level: 'intermediate', levelSince: 8 }, 14)).toBe(null);
    expect(levelUpOffer(lv, { level: 'intermediate', levelSince: 8 }, 15)).toBe('advanced');
    expect(levelUpOffer(lv, { level: 'advanced' }, 40)).toBe(null);
    expect(levelUpOffer(one, { level: 'beginner' }, 40)).toBe(null);
  });
  it('pay the badge of the level, and a late move up pays the level before', () => {
    expect(finishTier(lv, { level: 'beginner' }, 30)).toBe('bronze');
    expect(finishTier(lv, { level: 'advanced' }, 30)).toBe('gold');
    expect(levelUpDeadline(30)).toBe(15);
    expect(finishTier(lv, { level: 'intermediate', levelSince: 15, levelFrom: 'beginner' }, 30)).toBe('silver');
    expect(finishTier(lv, { level: 'intermediate', levelSince: 16, levelFrom: 'beginner' }, 30)).toBe('bronze');
    expect(finishTier(one, { level: 'advanced' }, 30)).toBe(null);
  });
});

describe('undo today', () => {
  it('reopens a day marked by mistake', () => {
    const a = logTask(one, rec('2026-01-01'), '2026-01-01', 'p', 30);
    if ('error' in a) throw new Error(a.error);
    const u = undoToday(one, a.rec, '2026-01-01');
    if ('error' in u) throw new Error(u.error);
    expect(u.view.doneToday).toBe(false);
    expect(u.view.doneCount).toBe(0);
  });
  it('leaves earlier days alone and refuses when there is nothing to undo', () => {
    const a = logTask(one, rec('2026-01-01'), '2026-01-01', 'p', 30);
    if ('error' in a) throw new Error(a.error);
    expect(undoToday(one, a.rec, '2026-01-02')).toHaveProperty('error');
    expect(dailyView(one, a.rec, '2026-01-02').doneCount).toBe(1);
  });
});
