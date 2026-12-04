import { describe, it, expect } from 'vitest';
import { programHook } from './programMarketing';
import { MOCK_PROGRAMS } from './programs';

const STOCK = 'Broadly hard to kill. Strong enough, fit enough, and bad at nothing.';

describe('the line under a program\'s name', () => {
  it('is the program\'s own opening sentence', () => {
    expect(programHook('Do you have what it takes to be a Royal Marines Commando? An 8-week base-building program.', STOCK))
      .toBe('Do you have what it takes to be a Royal Marines Commando?');
  });
  it('does not stop at a decimal point', () => {
    expect(programHook('Run 1.5 miles faster in six weeks. Then keep going.', STOCK)).toBe('Run 1.5 miles faster in six weeks.');
  });
  it('keeps the clause before a dash when the sentence is too long', () => {
    const long = 'A 90-day, 3-phase mission built to strip fat and build real conditioning — for men and women, home-friendly (dumbbells + bodyweight, no gym required), with daily cardio and circuits that scale.';
    expect(programHook(long, STOCK)).toBe('A 90-day, 3-phase mission built to strip fat and build real conditioning.');
  });
  it('skips an opening disclaimer for the pitch after the dash', () => {
    expect(programHook('Not an official French Foreign Legion training plan — a realistic civilian program built to develop the strength and endurance Legionnaires train for. 90 days.', STOCK))
      .toBe('A realistic civilian program built to develop the strength and endurance Legionnaires train for.');
  });
  it('falls back to the stock line with no description, or one that cannot be cut cleanly', () => {
    expect(programHook(undefined, STOCK)).toBe(STOCK);
    expect(programHook('', STOCK)).toBe(STOCK);
    expect(programHook(`${'word '.repeat(60)}end.`, STOCK)).toBe(STOCK);
  });
  it('gives the built-in programs different lines from one another', () => {
    const lines = MOCK_PROGRAMS.map((p) => programHook(p.description, STOCK));
    for (const l of lines) expect(l.length).toBeLessThanOrEqual(150);
    expect(new Set(lines).size).toBeGreaterThan(lines.length / 2);
  });
});
