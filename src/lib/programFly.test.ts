import { describe, expect, it } from 'vitest';
import type { Program } from '@/types';
import { buildProgramFly, dateAfter, gateAt } from './programFly';
import { buildProgramMarketing } from './programMarketing';
import { MOCK_PROGRAMS } from './programs';

const base = { id: 'x', name: 'X', description: 'Short.', level: 'beginner', goal: 'strength', weeks: 12, daysPerWeek: 4 } as unknown as Program;
const fly = (p: Partial<Program>) => { const q = { ...base, ...p } as Program; return buildProgramFly(q, buildProgramMarketing(q)); };
const ph = (label: string, startWeek: number, endWeek: number) => ({ label, startWeek, endWeek, id: label, schedule: [] });

describe('buildProgramFly', () => {
  it('counts the sessions of each stage and the running total', () => {
    const f = fly({ phases: [ph('Phase 1: Base', 1, 5), ph('Deload', 6, 6), ph('Build', 7, 12)] });
    expect(f.totalSessions).toBe(48);
    expect(f.stages.map((s) => [s.name, s.weeks, s.sessions, s.done])).toEqual([['Base', 'Weeks 1–5', 20, 20], ['Deload', 'Week 6', 4, 24], ['Build', 'Weeks 7–12', 24, 48]]);
    expect(f.stages[1].outcome).toBeNull();
    expect(f.stages[2].line).toContain('24 more sessions');
  });
  it('uses one cycle, and no finish line, for an ongoing program', () => {
    const f = fly({ ongoing: true, weeks: 52, cycleWeeks: 4, phases: [ph('A', 1, 2), ph('B', 3, 4)] });
    expect([f.weeks, f.totalSessions]).toEqual([4, 16]);
    expect(f.stages.some((s) => /Last stretch/.test(s.line))).toBe(false);
  });
  it('has one stage when the program has no phases', () => {
    expect(fly({ phases: undefined }).stages).toHaveLength(1);
  });
  it('shows the full brief only when it adds something, without markdown', () => {
    expect(fly({}).brief).toBeNull();
    expect(fly({ description: 'Short line.\n\n**Bold** words that say a good deal more than the first line does.' }).brief).not.toContain('**');
  });
  it('ends every built-in program on its own total', () => {
    for (const p of MOCK_PROGRAMS) {
      const f = buildProgramFly(p, buildProgramMarketing(p));
      expect(f.stages[f.stages.length - 1].done, p.name).toBe(f.totalSessions);
    }
  });
});

describe('dateAfter', () => {
  it('lands on the same weekday across a clock change and a year end', () => {
    expect(dateAfter(new Date(2026, 11, 24, 23, 30), 13)).toBe('25 March');
    expect(dateAfter(new Date(2026, 9, 20, 0, 10), 1, 'short')).toBe('27 Oct');
  });
});

describe('gateAt', () => {
  it('shows the gate you are at and hides the ones behind you', () => {
    expect(gateAt(2, 2)).toMatchObject({ visibility: 'visible', pointerEvents: 'auto', '--in': 1 });
    expect(gateAt(1, 2).visibility).toBe('hidden');
    expect(gateAt(3, 2)).toMatchObject({ visibility: 'visible', '--in': 0, pointerEvents: 'none' });
  });
});
