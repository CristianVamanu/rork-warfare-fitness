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
  it('uses the stock line only when there is no description', () => {
    expect(programHook(undefined, STOCK)).toBe(STOCK);
    expect(programHook('', STOCK)).toBe(STOCK);
  });
  it('shows a long opening sentence whole instead of the stock line', () => {
    const warpath = 'The Warpath is a 12 week program designed to combat anxiety through a structured approach that combines strength training, high-intensity intervals, and recovery methods.';
    expect(programHook(warpath, STOCK)).toBe(warpath);
  });
  it('cuts a very long sentence at a word, never the stock line', () => {
    const line = programHook(`${'word '.repeat(60)}end.`, STOCK);
    expect(line).not.toBe(STOCK);
    expect(line.endsWith('word…')).toBe(true);
    expect(line.length).toBeLessThanOrEqual(241);
  });
  it('gives the built-in programs different lines from one another', () => {
    const lines = MOCK_PROGRAMS.map((p) => programHook(p.description, STOCK));
    for (const l of lines) expect(l.length).toBeLessThanOrEqual(241);
    expect(new Set(lines).size).toBeGreaterThan(lines.length / 2);
  });
});
