import type { Program } from '@/types';
import { withHouseSwaps } from '../houseSwaps';
import { demoMatch, findDemo } from './find';

export interface Demo3DGap {
  programId: string; programName: string; exercises: number;
  /** Exercises that would show an old video or nothing, and the weeks they are in. */
  missing: { name: string; weeks: string }[];
  /** Matched only by having the same words: worth a look by a person. */
  unsure: { name: string; demo: string }[];
}

/** Every exercise of every week of a program, as members see it, that has no 3D demo. */
export function demoGaps(program: Program): Demo3DGap {
  const p = withHouseSwaps(program);
  const parts = p.phases?.length
    ? p.phases.map((ph) => ({ weeks: ph.startWeek === ph.endWeek ? `week ${ph.startWeek}` : `weeks ${ph.startWeek}-${ph.endWeek}`, list: (ph.schedule ?? []).flatMap((d) => d.exercises ?? []) }))
    : [{ weeks: 'every week', list: p.schedule?.length ? p.schedule.flatMap((d) => d.exercises ?? []) : (p.exercises ?? []) }];
  const seen = new Set<string>(); const missing = new Map<string, Set<string>>(); const unsure = new Map<string, string>();
  for (const { weeks, list } of parts) for (const ex of list) {
    if (!ex.name) continue;
    seen.add(ex.name);
    const demo = findDemo(ex.name, ex.videoUrl);
    if (!demo) missing.set(ex.name, (missing.get(ex.name) ?? new Set()).add(weeks));
    else if (demoMatch(ex.name) === 'words') unsure.set(ex.name, demo.name);
  }
  return {
    programId: program.id, programName: program.name, exercises: seen.size,
    missing: [...missing].map(([name, weeks]) => ({ name, weeks: [...weeks].join(', ') })),
    unsure: [...unsure].map(([name, demo]) => ({ name, demo })),
  };
}
