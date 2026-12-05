import { describe, it, expect } from 'vitest';
import { isOngoing, lengthLabel, lengthShort, lengthTerse, totalSessions, lengthAndDays, ongoingProblem, storedWeeks, ONGOING_STORED_WEEKS } from './programLength';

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
  it('refuses ongoing together with phases, and allows everything else', () => {
    expect(ongoingProblem({ ongoing: true, phases: [{}] })).toMatch(/cannot have phases/);
    expect(ongoingProblem({ ongoing: true, phases: [] })).toBeNull(); expect(ongoingProblem({ ongoing: true })).toBeNull();
    expect(ongoingProblem({ ongoing: false, phases: [{}, {}] })).toBeNull(); expect(ongoingProblem({ phases: [{}] })).toBeNull();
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
});
