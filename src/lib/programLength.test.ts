import { describe, it, expect } from 'vitest';
import { isOngoing, lengthLabel, lengthShort, lengthTerse, totalSessions, lengthAndDays, ongoingProblem, storedWeeks, ONGOING_STORED_WEEKS, cycleWeeksOf, cyclePosition } from './programLength';

describe('programLength', () => {
  it('reads a fixed-length program exactly as before', () => {
    const p = { weeks: 12, daysPerWeek: 4 };
    expect(isOngoing(p)).toBe(false);
    expect(lengthLabel(p)).toBe('12 weeks'); expect(lengthShort(p)).toBe('12 wk'); expect(lengthTerse(p)).toBe('12w');
    expect(totalSessions(p)).toBe(48); expect(lengthAndDays(p)).toBe('12 weeks · 4 days a week');
    expect(lengthLabel({ weeks: 1 })).toBe('1 week'); expect(lengthAndDays({ weeks: 8, daysPerWeek: 1 })).toBe('8 weeks · 1 day a week');
  });
  it('never prints the stored week count of an ongoing program', () => {
    const p = { weeks: 52, daysPerWeek: 6, ongoing: true };
    expect(isOngoing(p)).toBe(true);
    for (const s of [lengthLabel(p), lengthShort(p), lengthTerse(p), lengthAndDays(p)]) expect(s).not.toMatch(/52/);
    expect(lengthLabel(p)).toBe('Ongoing'); expect(lengthAndDays(p)).toBe('Ongoing · 6 days a week');
    expect(totalSessions(p)).toBeNull();
  });
  it('treats anything but ongoing === true as fixed length, and survives bad data', () => {
    expect(isOngoing({ weeks: 8, ongoing: false })).toBe(false); expect(isOngoing(null)).toBe(false); expect(isOngoing(undefined)).toBe(false);
    expect(isOngoing({ weeks: 8, ongoing: 'yes' as never })).toBe(false);
    expect(lengthLabel(null)).toBe('1 week'); expect(lengthLabel({ weeks: 0 })).toBe('1 week'); expect(totalSessions({})).toBe(1);
  });
  it('accepts an ongoing program with a sensible cycle length, phases or not', () => {
    expect(ongoingProblem({ ongoing: true, cycleWeeks: 1 })).toBeNull(); expect(ongoingProblem({ ongoing: true, cycleWeeks: 4 })).toBeNull();
    expect(ongoingProblem({ ongoing: true, cycleWeeks: 52 })).toBeNull();
    for (const bad of [0, 53, 2.5, NaN, undefined, null]) expect(ongoingProblem({ ongoing: true, cycleWeeks: bad as never })).toMatch(/between 1 and 52/);
    expect(ongoingProblem({ ongoing: false, cycleWeeks: 0 })).toBeNull(); expect(ongoingProblem({})).toBeNull();
  });
  it('works out the cycle length, including for programs saved before cycles existed', () => {
    expect(cycleWeeksOf({ ongoing: true, cycleWeeks: 4 })).toBe(4);
    expect(cycleWeeksOf({ ongoing: true })).toBe(1);                                   // saved before cycles: one repeating week
    expect(cycleWeeksOf({ ongoing: true, phases: [{ endWeek: 2 }, { endWeek: 4 }] })).toBe(4); // no number stored: the phases say
    expect(cycleWeeksOf({ ongoing: true, cycleWeeks: 99 })).toBe(52);
    expect(cycleWeeksOf({ ongoing: false, cycleWeeks: 4 })).toBeNull(); expect(cycleWeeksOf(null)).toBeNull();
  });
  it('places an absolute week in the cycle', () => {
    expect([1, 2, 3, 4, 5, 8, 9].map((w) => cyclePosition(w, 4))).toEqual([
      { cycle: 1, week: 1 }, { cycle: 1, week: 2 }, { cycle: 1, week: 3 }, { cycle: 1, week: 4 }, { cycle: 2, week: 1 }, { cycle: 2, week: 4 }, { cycle: 3, week: 1 }]);
    expect(cyclePosition(7, 1)).toEqual({ cycle: 7, week: 1 });
  });
  it('names a repeating cycle in the length, and a single week plainly', () => {
    expect(lengthLabel({ ongoing: true, cycleWeeks: 4, weeks: 52 })).toBe('Ongoing, 4-week cycle');
    expect(lengthLabel({ ongoing: true, cycleWeeks: 1, weeks: 52 })).toBe('Ongoing');
    expect(lengthAndDays({ ongoing: true, cycleWeeks: 3, weeks: 52, daysPerWeek: 5 })).toBe('Ongoing, 3-week cycle · 5 days a week');
  });
  it('stores the admin\'s week count for a fixed program and the placeholder for an ongoing one', () => {
    expect(storedWeeks({ weeks: 12 })).toBe(12); expect(storedWeeks({ weeks: 12, ongoing: false })).toBe(12);
    expect(storedWeeks({ weeks: 3, ongoing: true })).toBe(ONGOING_STORED_WEEKS);
  });
});

import { buildProgramMarketing } from './programMarketing';
import { MOCK_PROGRAMS } from './programs';

describe('marketing copy for an ongoing program', () => {
  const base = MOCK_PROGRAMS[0];
  const fixed = buildProgramMarketing({ ...base, phases: [] });
  const open = buildProgramMarketing({ ...base, phases: [], ongoing: true, weeks: 52 });
  const everything = (m: typeof open) => JSON.stringify([m.seoTitle, m.seoDescription, m.subheadline, m.stats, m.commitment, m.sessionsLine, m.faq]);

  it('never quotes a length or a total', () => {
    expect(everything(open)).not.toMatch(/52|week program|weeks\b.*total|in total/i);
    expect(open.ongoing).toBe(true);
    expect(open.stats.find((s) => s.label === 'Length')?.value).toBe('Ongoing');
    expect(open.sessionsLine).toBe(`${base.daysPerWeek} sessions a week`);
    expect(open.seoTitle).toContain('Ongoing');
  });
  it('leaves a fixed program\'s copy as it was', () => {
    expect(fixed.ongoing).toBe(false);
    expect(fixed.stats.find((s) => s.label === 'Length')?.value).toBe(`${base.weeks} weeks`);
    expect(fixed.sessionsLine).toBe(`${base.weeks * base.daysPerWeek} sessions`);
    expect(fixed.seoTitle).toContain(`${base.weeks}-Week`);
    expect(fixed.commitment).toContain(`for ${base.weeks} weeks`);
  });
  it('describes a repeating cycle, with its phases, without quoting the stored week count', () => {
    const cyc = buildProgramMarketing({ ...base, ongoing: true, weeks: 52, cycleWeeks: 4, phases: [
      { id: 'a', label: 'Base', startWeek: 1, endWeek: 2, schedule: base.schedule ?? [] },
      { id: 'b', label: 'Peak', startWeek: 3, endWeek: 4, schedule: base.schedule ?? [] },
    ] });
    expect(everything(cyc)).not.toMatch(/52/);
    expect(cyc.stats.find((s) => s.label === 'Length')?.value).toBe('4-week cycle');
    expect(cyc.commitment).toContain('a 4-week cycle that repeats');
    expect(cyc.phases).toEqual([{ label: 'Base', weeks: 'Weeks 1–2' }, { label: 'Peak', weeks: 'Weeks 3–4' }]);
  });
});
