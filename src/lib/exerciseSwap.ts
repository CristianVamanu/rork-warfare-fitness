/**
 * Alternatives for "Swap exercise" in a workout: lifts that train the same
 * movement, for when the machine is taken, the gym lacks the kit or
 * something hurts. Two sources, merged:
 *  1. A built-in list per movement pattern (always available).
 *  2. The admin's exercise library (Admin → Exercise library), matched on
 *     shared muscle groups, so swaps can come with a demo video.
 * Pure, unit-tested.
 */
import { exerciseKey } from './exerciseName';
import { replacementFor } from './houseSwaps';
import { libraryFinder } from './demo3d/key';

export interface SwapOption { name: string; videoUrl?: string; note: string }
interface LibraryEntry { name: string; aliases?: string[]; muscleGroups?: string[]; equipment?: string[]; videoUrl?: string }

// Order matters: more specific patterns first. Each list mixes gym, home and
// bodyweight choices; swapOptions puts the ones the member has kit for first.
const PATTERNS: { label: string; match: RegExp; options: string[] }[] = [
  // Before "row": a rowing machine or a swim is cardio, not a back exercise.
  { label: 'cardio', match: /\b(runs?|running|jog|walk|swim|ruck|sprints?|bike|cycling|rowing|rower|erg|elliptical|treadmill|skipping|jump rope)\b/i, options: ['Stationary Bike', 'Rowing Machine', 'Incline Walk', 'Elliptical', 'Jump Rope', 'Easy Run'] },
  { label: 'carry', match: /\bcarr(y|ies)\b/i, options: ["Farmer's Carry", 'Suitcase Carry', 'Sandbag Carry', 'Dumbbell Hold'] },
  { label: 'incline press', match: /incline.*(press|bench)/i, options: ['Incline Bench Press', 'Incline Dumbbell Press', 'Incline Machine Press', 'Feet-Elevated Push-Up'] },
  // Before "chest fly": a reverse fly or reverse pec deck trains the rear of
  // the shoulder, and was being offered chest flyes.
  { label: 'rear delts', match: /rear delt|reverse (pec deck|fl(y|ye|ies|yes))|face pull|pull.?apart/i, options: ['Reverse Pec Deck', 'Bent-Over Dumbbell Reverse Fly', 'Face Pull', 'Band Pull-Apart'] },
  { label: 'chest fly', match: /\bfl(y|ye|ys|yes|ies)\b|pec deck|crossover/i, options: ['Dumbbell Fly', 'Cable Fly', 'Pec Deck', 'Wide Push-Up'] },
  { label: 'triceps', match: /tricep|pushdown|skull|kickback|\bdips?\b|close.?grip|jm press/i, options: ['Triceps Pushdown', 'Overhead Triceps Extension', 'Skull Crusher', 'Close-Grip Bench Press', 'Dips', 'Diamond Push-Up', 'Bench Dip'] },
  { label: 'hamstrings', match: /leg curl|hamstring curl|nordic/i, options: ['Lying Leg Curl', 'Seated Leg Curl', 'Nordic Curl', 'Romanian Deadlift', 'Dumbbell Romanian Deadlift', 'Glute Bridge Walkout'] },
  { label: 'biceps', match: /curl/i, options: ['Barbell Curl', 'Dumbbell Curl', 'Hammer Curl', 'Cable Curl', 'Preacher Curl', 'Band Curl', 'Chin-Up'] },
  { label: 'side delts', match: /lateral raise|side raise|upright row/i, options: ['Lateral Raise', 'Cable Lateral Raise', 'Machine Lateral Raise', 'Band Lateral Raise'] },
  // "Toe Press on Leg Press Machine" is a calf raise, not a squat.
  { label: 'calves', match: /calf|toe press/i, options: ['Standing Calf Raise', 'Seated Calf Raise', 'Leg Press Calf Raise', 'Single-Leg Calf Raise'] },
  { label: 'quads', match: /leg extension|sissy/i, options: ['Leg Extension', 'Goblet Squat', 'Leg Press', 'Sissy Squat', 'Wall Sit'] },
  { label: 'lunge', match: /lunge|split squat|step.?up/i, options: ['Walking Lunge', 'Reverse Lunge', 'Bulgarian Split Squat', 'Step-Up'] },
  { label: 'swing', match: /swing/i, options: ['Kettlebell Swing', 'Dumbbell Swing', 'Hip Thrust', 'Dumbbell Romanian Deadlift', 'Glute Bridge'] },
  { label: 'hinge', match: /deadlift|rdl|hip thrust|good morning|back extension|glute bridge/i, options: ['Romanian Deadlift', 'Dumbbell Romanian Deadlift', 'Trap Bar Deadlift', 'Hip Thrust', 'Back Extension', 'Glute Bridge', 'Single-Leg Glute Bridge'] },
  { label: 'squat', match: /squat|leg press|hack/i, options: ['Back Squat', 'Goblet Squat', 'Leg Press', 'Hack Squat', 'Smith Machine Squat', 'Bodyweight Squat', 'Reverse Lunge'] },
  { label: 'vertical pull', match: /pull.?up|chin.?up|pulldown|pull.?down/i, options: ['Lat Pulldown', 'Assisted Pull-Up', 'Pull-Up', 'Chin-Up', 'Single-Arm Cable Pulldown', 'Band Pulldown', 'Inverted Row'] },
  // Whole word only: "Medicine Ball Throw" and "Narrow Push-Up" contain "row".
  { label: 'row', match: /\brows?\b/i, options: ['Dumbbell Row', 'Seated Cable Row', 'Chest-Supported Row', 'Machine Row', 'Barbell Row', 'Inverted Row', 'Band Row'] },
  { label: 'overhead press', match: /overhead|shoulder press|military|arnold|ohp|pike push/i, options: ['Dumbbell Shoulder Press', 'Machine Shoulder Press', 'Overhead Press', 'Arnold Press', 'Landmine Press', 'Pike Push-Up'] },
  { label: 'chest press', match: /bench|chest.*press|push.?up|floor press/i, options: ['Dumbbell Bench Press', 'Machine Chest Press', 'Bench Press', 'Push-Up', 'Smith Machine Bench Press', 'Dumbbell Floor Press', 'Incline Push-Up', 'Knee Push-Up'] },
  { label: 'core', match: /plank|crunch|sit.?up|dead bug|knee raise|leg raise|rollout|pallof|russian twist|jackknife|scissors|flutter|l.?sit|v.?up|mountain climber|\babs\b/i, options: ['Plank', 'Dead Bug', 'Hanging Knee Raise', 'Cable Crunch', 'Ab Wheel Rollout', 'Bicycle Crunch', 'Lying Leg Raise'] },
];

/**
 * How much kit a lift needs: 0 bodyweight, 1 dumbbells/kettlebells/bands,
 * 2 a gym. The named implement wins over the movement ("Dumbbell Bench
 * Press" is home kit), and a bare "Bench Press" or "Deadlift" is the barbell
 * version by convention.
 */
export function swapKitTier(name: string): 0 | 1 | 2 {
  const n = name.toLowerCase();
  if (/barbell|smith|machine|cable|leg press|pulldown|pec deck|hack squat|trap bar|preacher|landmine|leg extension|leg curl|elliptical|stationary bike|pushdown|ez bar|chest-supported|back extension/.test(n)) return 2;
  if (/kettlebell|dumbbell|\bdb\b|\bkb\b|band|sandbag|farmer|suitcase|goblet|ab wheel|jump rope|hammer curl|lateral raise|skull|arnold|overhead triceps/.test(n)) return 1;
  if (/bench press|deadlift|back squat|front squat|overhead press|hip thrust/.test(n)) return 2;
  return 0;
}
const KIT_RANK: Record<string, number> = { minimal: 0, home: 1, 'full-gym': 2 };

// Patterns close enough to stand in for each other when the library's muscle
// tags match (a cable fly for a bench press, a row for a pull-up).
const FAMILY: Record<string, string> = {
  'incline press': 'chest', 'chest fly': 'chest', 'chest press': 'chest',
  'vertical pull': 'back', row: 'back',
  squat: 'knee', lunge: 'knee', quads: 'knee',
  hinge: 'hip', hamstrings: 'hip',
};
const fam = (p: string) => FAMILY[p] ?? p;

export function movementPattern(name: string): string | null {
  return PATTERNS.find((p) => p.match.test(name))?.label ?? null;
}

export function swapOptions(
  current: { name: string; muscleGroup?: string },
  library: LibraryEntry[] = [],
  max = 8,
  // The member's kit answer ('minimal' | 'home' | 'full-gym'). Options they
  // can do with it are listed first; the rest stay, lower down, because
  // someone who trains at home may be in a hotel gym today.
  equipment?: string,
): SwapOption[] {
  const key = exerciseKey(current.name);
  const find = libraryFinder(library);
  const self = find(current.name);
  // Labels that say nothing about the movement ("Full body", a day name)
  // used to match everything: a pull-up on a full-body day was offered
  // lunges. They are ignored for matching.
  const GENERIC = /full.?body|total.?body|whole.?body|conditioning|cardio|circuit|^day\b|workout/i;
  const muscles = new Set(
    [...(self?.muscleGroups ?? []), ...(current.muscleGroup ? [current.muscleGroup] : [])]
      .map((m) => m.toLowerCase()).filter((m) => !GENERIC.test(m)),
  );

  const out: SwapOption[] = [];
  const seen = new Set([key]);
  const add = (name: string, note: string) => {
    const k = exerciseKey(name);
    if (!k || seen.has(k) || replacementFor(name)) return;
    seen.add(k);
    const lib = find(name);
    out.push({ name: lib?.name ?? name, videoUrl: lib?.videoUrl || undefined, note });
  };

  const pattern = PATTERNS.find((p) => p.match.test(current.name));
  if (pattern) pattern.options.forEach((o) => add(o, `Same movement (${pattern.label})`));

  if (muscles.size) {
    library
      .map((e) => ({ e, overlap: (e.muscleGroups ?? []).filter((m) => muscles.has(m.toLowerCase())).length }))
      .filter((x) => x.overlap > 0)
      // A library lift with its own, different movement pattern is not a swap
      // for this one (a lunge is never a pull-up substitute), even if the
      // muscle tags overlap.
      .filter(({ e }) => { const lp = movementPattern(e.name); return !pattern || !lp || fam(lp) === fam(pattern.label); })
      .sort((a, b) => b.overlap - a.overlap)
      .forEach(({ e }) => add(e.name, `Works ${(e.muscleGroups ?? []).slice(0, 2).join(' and ').toLowerCase()}`));
  }
  // With the library loaded, only swaps that can be shown; the rest are a last resort.
  const shown = out.filter((o) => o.videoUrl);
  if (shown.length >= 3) out.splice(0, out.length, ...shown);
  const rank = equipment ? KIT_RANK[equipment] : undefined;
  if (rank === undefined) return out.slice(0, max);
  const fits = (o: SwapOption) => swapKitTier(o.name) <= rank;
  return [...out.filter(fits), ...out.filter((o) => !fits(o))].slice(0, max);
}
