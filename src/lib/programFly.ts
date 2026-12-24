import type { Program } from '@/types';
import type { ProgramMarketing } from './programMarketing';
import { cycleWeeksOf } from './programLength';

/**
 * The gates a visitor flies through on a program page, from today to the day
 * they finish. Same rules as programMarketing.ts: every number comes from the
 * program document, and no exercise, set or rep is ever published.
 */

/** The outcomes from programMarketing.ts, said to the reader. Same claims, same order. */
const YOU: Record<Program['goal'], string[]> = {
  strength: ['You lift heavier on the lifts that matter.', 'You never guess the next weight. Your plan moves it for you.', 'Your joints get stronger along with your lifts.', 'You have a base that makes all other training easier.'],
  hypertrophy: ['You build size where you want it.', 'You do a bit more at the right time, never at random.', 'You recover enough to keep going instead of stalling.', 'Your body shows the work you put in.'],
  endurance: ['Your engine holds up under load, not just on a treadmill.', 'You are ready for rucks, hills and long days.', 'You know what you can still do when it stops being fun.', 'You get your breath back in minutes, not hours.'],
  'weight-loss': ['You drop fat and keep your strength.', 'You last longer every week, not just sweat more.', 'You know what to eat, worked out for your body.', 'You go at a pace you can keep to the end.'],
  general: ['You get stronger, fitter and more mobile together.', 'Your body handles whatever your week throws at it.', 'You stay consistent, because it fits your life.', 'You have a base to build on in any direction.'],
};

export interface FlyStage {
  name: string;
  /** "Weeks 1–4" */
  weeks: string;
  startWeek: number;
  endWeek: number;
  sessions: number;
  /** Sessions behind you when the stage ends. */
  done: number;
  line: string;
  outcome: string | null;
}

export interface ProgramFly {
  /** Weeks to the finish, or to the end of the first cycle of an ongoing program. */
  weeks: number;
  ongoing: boolean;
  totalSessions: number;
  daysPerWeek: number;
  stages: FlyStage[];
  outcomes: string[];
  /** The admin's full description as plain text, only when it says more than the opening line. */
  brief: string | null;
}

export const plainText = (s: string | undefined) => (s ?? '').replace(/\*\*|^#+\s*/gm, '').replace(/[ \t]+/g, ' ').trim();

export function buildProgramFly(p: Program, m: ProgramMarketing): ProgramFly {
  const ongoing = p.ongoing === true;
  const weeks = Math.max(1, ongoing ? cycleWeeksOf(p) ?? 1 : p.weeks);
  const perWeek = Math.min(7, Math.max(1, p.daysPerWeek));
  const totalSessions = weeks * perWeek;
  const outcomes = YOU[p.goal] ?? YOU.general;
  const phases = p.phases?.length ? p.phases : [{ label: ongoing ? 'Your week, on repeat' : 'Your program', startWeek: 1, endWeek: weeks }];
  const stages = phases.map((ph, i): FlyStage => {
    const last = i === phases.length - 1;
    const easy = /deload|recovery/i.test(ph.label);
    const sessions = Math.max(1, ph.endWeek - ph.startWeek + 1) * perWeek;
    let line = 'Your weights and reps go up as you hit your targets.';
    if (easy) line = last && !ongoing ? 'You finish on an easier stretch, so you end fresh.' : 'Easier on purpose, so you recover and come back stronger.';
    else if (i === 0) line = 'You start here. Every set is written out, you just follow it.';
    else if (last && !ongoing) line = `Last stretch. ${sessions} more sessions and you are there.`;
    return {
      name: ph.label.replace(/^(Phase|Week|Level) \d+:\s*/i, ''),
      weeks: ph.startWeek === ph.endWeek ? `Week ${ph.startWeek}` : `Weeks ${ph.startWeek}–${ph.endWeek}`,
      startWeek: ph.startWeek, endWeek: ph.endWeek, sessions, done: Math.min(totalSessions, ph.endWeek * perWeek), line,
      outcome: easy ? null : outcomes[i % outcomes.length],
    };
  });
  const brief = plainText(p.description);
  return { weeks, ongoing, totalSessions, daysPerWeek: perWeek, stages, outcomes, brief: brief.length > m.hook.length + 20 ? brief : null };
}

/** The date `weeks` weeks after `start`, as the reader writes it: "25 March" or "25 Mar". */
export function dateAfter(start: Date, weeks: number, month: 'long' | 'short' = 'long'): string {
  const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + Math.round(weeks * 7));
  return d.toLocaleDateString('en-GB', { day: 'numeric', month });
}

/** Where gate `i` stands when the visitor has flown to `z` (1 = one gate). Shared by the server's first paint and the flight. */
export function gateAt(i: number, z: number, still = false) {
  const d = (i - z) * 1500;
  const f = Math.min(1, Math.abs(d) / 1500);
  const sway = still ? 0 : Math.sin(i * 2.1) * f * 150;
  const drift = still ? 0 : Math.cos(i * 1.7) * f * 50;
  const near = Math.abs(d) < 430;
  return {
    visibility: (d > 4600 || d < -690 ? 'hidden' : 'visible') as 'hidden' | 'visible',
    transform: `translate3d(${sway.toFixed(1)}px, ${drift.toFixed(1)}px, ${(-d).toFixed(1)}px) rotateZ(${(sway * 0.03).toFixed(2)}deg)`,
    opacity: (d < 0 ? Math.max(0, 1 + d / 560) : Math.max(0, 1 - d / 4600)).toFixed(3),
    pointerEvents: (Math.abs(d) < 300 ? 'auto' : 'none') as 'auto' | 'none',
    '--in': near ? 1 : 0,
    '--bg': Math.max(0, 0.9 - Math.abs(d) / 700).toFixed(3),
  };
}
