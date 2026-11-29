import { exerciseKey } from '../exerciseName';

/**
 * Picks the demo clip for a ranked lift from the exercise library.
 *
 * Library clips are named by variation ("Barbell Bent-over Row Overgrip",
 * "Chin-ups (narrow parallel grip)"), and names differ between libraries, so
 * this works in two passes: an exact name from NAMES first, then a rule (words
 * the name must have, and words that mean a different exercise). A wrong
 * variation is worse than no demo, so when nothing passes it returns null.
 */
interface Clip { name: string; aliases?: string[]; videoUrl: string }

const NAMES: Record<string, string[]> = {
  row: ['Barbell Bent-over Row Overgrip', 'Barbell Bent-over Row', 'Bent Over Barbell Row', 'Barbell Row'],
  chinup: ['Close Grip Chin-up', 'Chin-up', 'Chin-ups'],
  pullup: ['Pull-up (shoulder grip)', 'Pull-up', 'Pull-ups'],
  dip: ['Chest Dips', 'Triceps Dips', 'Dips'],
  pushup: ['Push-ups', 'Push-up'],
  squat: ['Classic Barbell Squat', 'Barbell Squat', 'Squat'],
  ohp: ['Military Press', 'Overhead Press', 'Barbell Overhead Press'],
  bench: ['Barbell Bench Press', 'Bench Press'],
  deadlift: ['Barbell Deadlift', 'Deadlift'],
};

const OTHER_KIT = ['dumbbell', 'db ', 'kettlebell', 'cable', 'band', 'lever', 'machine', 'smith', 'sled', 'trx', 'strap', 'stretch', 'assisted', 'ez '];
const RULES: Record<string, { any: string[]; all?: string[]; not: string[] }> = {
  row: { any: ['bent over row', 'bent-over row', 'barbell row'], not: [...OTHER_KIT, 'upright', 'seated', 't-bar', 't bar', 'incline', 'lying', 'inverted', 'one arm', 'single', 'rear delt'] },
  chinup: { any: ['chin-up', 'chin up', 'chinup'], not: [...OTHER_KIT, 'parallel', 'narrow', 'chest'] },
  pullup: { any: ['pull-up', 'pull up', 'pullup'], not: [...OTHER_KIT, 'chin', 'bench', 'commando', 'hammer', 'parallel', 'behind'] },
  dip: { any: ['dip'], not: [...OTHER_KIT, 'bench', 'scapula', 'reverse', 'seated', 'ring'] },
  pushup: { any: ['push-up', 'push up', 'pushup'], not: [...OTHER_KIT, 'incline', 'decline', 'close', 'wide', 'deep', 'diamond', 'knee', 'pike', 'clap', 'archer', 'one arm', 'spiderman'] },
  squat: { any: ['squat'], not: [...OTHER_KIT, 'front', 'goblet', 'hack', 'sissy', 'single', 'split', 'jump', 'sumo', 'chair', 'overhead', 'pistol', 'bulgarian', 'zercher'] },
  ohp: { any: ['military press', 'overhead press', 'shoulder press'], not: [...OTHER_KIT, 'seated', 'behind', 'arnold', 'alternate', 'push press'] },
  bench: { any: ['bench press'], not: [...OTHER_KIT, 'incline', 'decline', 'close', 'reverse', 'floor'] },
  deadlift: { any: ['deadlift'], not: [...OTHER_KIT, 'straight leg', 'stiff', 'romanian', 'single', 'sumo', 'trap bar', 'hex', 'deficit', 'rack'] },
};

export function pickDemoClip<T extends Clip>(liftId: string, extraKeys: string[], library: T[]): T | null {
  const wanted = [...(NAMES[liftId] ?? []).map((n) => exerciseKey(n)), ...extraKeys];
  const keyed = library.map((v) => ({ v, names: [v.name, ...(v.aliases ?? [])].filter(Boolean) }));
  for (const k of wanted) { const hit = keyed.find((x) => x.names.some((n) => exerciseKey(n) === k)); if (hit) return hit.v; }
  const rule = RULES[liftId];
  if (!rule) return null;
  const ok = (name: string) => { const n = ` ${name.toLowerCase()} `; return rule.any.some((w) => n.includes(w)) && !rule.not.some((w) => n.includes(w)); };
  // The plainest name is the standard version of the lift.
  return keyed.filter((x) => ok(x.v.name)).sort((a, b) => a.v.name.length - b.v.name.length)[0]?.v ?? null;
}
