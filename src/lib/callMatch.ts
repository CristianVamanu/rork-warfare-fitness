/**
 * The program that /call hands out at the end of the chat.
 *
 * Three answers pick it: the goal, the place, and whether they train now.
 * Slugs are the ones /free-plan/<slug> uses. A program that is no longer on
 * offer in the admin is never shown; the page links to the chooser instead.
 */
export type CallGoal = 'fat' | 'muscle' | 'fit';
export type CallPlace = 'home' | 'gym';
export interface CallProgram { name: string; slug: string; line: string; meta: string }

export const CALL_PROGRAMS = {
  drop: { name: 'Drop 5', slug: 'drop-5', line: 'Weight loss at home.', meta: 'Beginner, 4 days a week, very little kit' },
  min: { name: '30-Min Home Program', slug: '30-min-home-program', line: 'Short bodyweight workouts.', meta: 'Beginner, 4 days a week' },
  front: { name: 'Home Front', slug: 'home-front', line: 'Full fitness at home.', meta: 'Beginner, 4 days a week, dumbbells and bands' },
  burn: { name: 'Burn Ops', slug: 'burn-ops', line: 'Burn fat, no gym.', meta: 'Intermediate, 5 days a week, dumbbells' },
  cali: { name: 'Calisthenics Program', slug: 'calisthenics-program', line: 'Bodyweight strength.', meta: 'Intermediate, 6 days a week' },
  fight: { name: 'Warfighter', slug: 'warfighter', line: 'Strength and cardio.', meta: 'Beginner, 5 days a week' },
  kettle: { name: 'Kettlebell Warfare', slug: 'kettlebell-warfare', line: 'Lean muscle with kettlebells.', meta: 'Intermediate, 5 days a week' },
  bulk: { name: 'Alpha Bulk', slug: 'alpha-bulk', line: 'Build muscle in the gym.', meta: 'Intermediate, 3 days a week' },
} satisfies Record<string, CallProgram>;

type Key = keyof typeof CALL_PROGRAMS;
/** [not training now, training now] */
const MATCH: Record<CallGoal, Record<CallPlace, [Key, Key]>> = {
  fat: { home: ['drop', 'burn'], gym: ['fight', 'kettle'] },
  muscle: { home: ['front', 'cali'], gym: ['bulk', 'bulk'] },
  fit: { home: ['front', 'cali'], gym: ['fight', 'fight'] },
};

export function matchCall(a: { why: string; goal: CallGoal; place: CallPlace; training: boolean }, open: readonly string[]): CallProgram | null {
  const short = a.why === 'time' && a.goal === 'fit' && a.place === 'home' && !a.training;
  const program = CALL_PROGRAMS[short ? 'min' : MATCH[a.goal][a.place][a.training ? 1 : 0]];
  return open.includes(program.slug) ? program : null;
}
