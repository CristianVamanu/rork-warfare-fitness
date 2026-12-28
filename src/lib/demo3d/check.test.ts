import { expect, it } from 'vitest';
import type { Program } from '@/types';
import { demoGaps } from './check';

const day = (...names: string[]) => ({ label: 'A', isRest: false, exercises: names.map((name) => ({ id: name, name, videoUrl: 'https://x/old.mp4' })) });
it('looks at every phase, after the accepted swaps, and does not count an old video as fine', () => {
  const p = { id: 'p', name: 'P', schedule: [day('Push-Up')], phases: [
    { startWeek: 1, endWeek: 4, schedule: [day('Push-Up', 'Kettlebell Snatch')] },
    { startWeek: 5, endWeek: 7, schedule: [day('Moon Walk Press', 'Max Pull-Ups (AMRAP) Strict')] },
    { startWeek: 8, endWeek: 8, schedule: [day('Moon Walk Press')] },
  ] } as unknown as Program;
  const r = demoGaps(p);
  expect(r.missing).toEqual([{ name: 'Moon Walk Press', weeks: 'weeks 5-7, week 8' }]);
  expect(r.unsure.map((u) => u.name)).toEqual(['Max Pull-Ups (AMRAP) Strict']);
  expect(r.exercises).toBe(4);
});
