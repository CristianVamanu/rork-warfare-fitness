/**
 * Scoring engine review: prints the numbers behind docs/STRENGTH_ENGINE_REVIEW.md.
 *   npx tsx scripts/strength-review.ts
 * Read-only: it runs the published default config, changes nothing.
 */
import { DEFAULT_STRENGTH_CONFIG as C, scoreSet, loadForScore, validateConfig, rankIndex, type StrengthConfig } from '../src/lib/strength/engine';

const BWS = [45, 55, 65, 80, 95, 110, 130, 160];
const row = (cells: (string | number)[]) => `| ${cells.join(' | ')} |`;
const out: string[] = [];
const p = (s = '') => out.push(s);

p('## A. Monotonicity and bounds');
let checks = 0, bad = 0;
for (const m of Object.values(C.exercises)) for (const sex of ['male', 'female'] as const) for (let bw = 35; bw <= 200; bw += 5) {
  let prev = 0;
  for (let w = 1; w <= 500; w += 1) {
    const r = scoreSet(m, sex, bw, m.metric === 'reps' ? { weightKg: 0, reps: w } : { weightKg: w, reps: 1 }, C);
    if (!r.ok) continue; checks++;
    if (r.score < prev || r.score < 1 || r.score > 1000 || rankIndex(r.score, C.ranks) < rankIndex(prev || 1, C.ranks)) bad++;
    prev = r.score;
  }
}
p(`${checks.toLocaleString()} score evaluations across every lift, both sexes, bodyweights 35 to 200 kg: ${bad} violations. validateConfig problems: ${validateConfig(C).length}.`);

p('\n## B. Load needed for Gold (400) and Apex (900), bench press, men, by bodyweight');
p(row(['Bodyweight', 'Gold kg', 'Gold x BW', 'Apex kg', 'Apex x BW'])); p(row(['---', '---', '---', '---', '---']));
for (const bw of BWS) { const g = loadForScore(C.exercises.bench, 'male', bw, 400, C)!, a = loadForScore(C.exercises.bench, 'male', bw, 900, C)!; p(row([`${bw} kg`, g.toFixed(0), (g / bw).toFixed(2), a.toFixed(0), (a / bw).toFixed(2)])); }

p('\n## C. Exponent sensitivity: Apex load (kg), men, exponent 0.67 (current) against the per-lift values in the literature');
const alt = (e: number): StrengthConfig => ({ ...C, bwExponent: e });
p(row(['Bodyweight', 'Bench 0.67', 'Bench 0.57', 'Change', 'Squat 0.67', 'Squat 0.60', 'Change'])); p(row(['---', '---', '---', '---', '---', '---', '---']));
for (const bw of BWS) {
  const b1 = loadForScore(C.exercises.bench, 'male', bw, 900, C)!, b2 = loadForScore(C.exercises.bench, 'male', bw, 900, alt(0.57))!;
  const s1 = loadForScore(C.exercises.squat, 'male', bw, 900, C)!, s2 = loadForScore(C.exercises.squat, 'male', bw, 900, alt(0.60))!;
  p(row([`${bw} kg`, b1.toFixed(0), b2.toFixed(0), `${(((b2 - b1) / b1) * 100).toFixed(1)}%`, s1.toFixed(0), s2.toFixed(0), `${(((s2 - s1) / s1) * 100).toFixed(1)}%`]));
}

p('\n## D. Same set, different exponent: score for a 1.5 x bodyweight bench single, men');
p(row(['Bodyweight', 'Score at 0.67', 'Score at 0.57', 'Score at 1.0 (plain bodyweight ratio)'])); p(row(['---', '---', '---', '---']));
for (const bw of BWS) { const sc = (c: StrengthConfig) => { const r = scoreSet(C.exercises.bench, 'male', bw, { weightKg: (bw * 1.5) / (1 + 1 / 30), reps: 1 }, c); return r.ok ? r.score : 0; }; p(row([`${bw} kg`, sc(C), sc(alt(0.57)), sc(alt(1))])); }

p('\n## E. Bodyweight lifts: added load for Gold and Apex, pull-up, men (scored as total load over bodyweight)');
p(row(['Bodyweight', 'Gold added kg', 'Apex added kg', 'Apex total kg'])); p(row(['---', '---', '---', '---']));
for (const bw of BWS) { const g = loadForScore(C.exercises.pullup, 'male', bw, 400, C)!, a = loadForScore(C.exercises.pullup, 'male', bw, 900, C)!; p(row([`${bw} kg`, g.toFixed(0), a.toFixed(0), (a + bw).toFixed(0)])); }

p('\n## F. Rank widths for the reference lifter (estimated max as a multiple of bodyweight), men');
p(row(['Rank', 'Bench', 'Squat', 'Deadlift', 'Overhead press', 'Row'])); p(row(['---', '---', '---', '---', '---', '---']));
C.ranks.forEach((r, i) => p(row([r.name, ...['bench', 'squat', 'deadlift', 'ohp', 'row'].map((k) => { const lo = loadForScore(C.exercises[k], 'male', 80, r.min, C)! / 80, hi = C.ranks[i + 1] ? loadForScore(C.exercises[k], 'male', 80, C.ranks[i + 1].min, C)! / 80 : null; return hi ? `${lo.toFixed(2)} to ${hi.toFixed(2)}` : `${lo.toFixed(2)}+`; })])));

p('\n## G. Women\'s anchors as a share of the men\'s (same multiple-of-bodyweight scale)');
p(row(['Lift', 'Bronze anchor', 'Apex anchor'])); p(row(['---', '---', '---']));
for (const m of Object.values(C.exercises)) if (m.metric === 'load') p(row([m.name, `${Math.round((m.anchors.female.a200 / m.anchors.male.a200) * 100)}%`, `${Math.round((m.anchors.female.a900 / m.anchors.male.a900) * 100)}%`]));

console.log(out.join('\n'));
