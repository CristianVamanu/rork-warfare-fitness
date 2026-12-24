import type { Program } from '@/types';
import { slugify } from '@/lib/slug';

/**
 * What the swipe chooser at /free-plan/pick shows for each program: a short
 * line, the filters it belongs to, and the order of the cards.
 *
 * The lines are written per program because a program's own description is a
 * paragraph and a card has room for four words. A program without a line
 * falls back to its goal, so a new one switched on in the admin still reads
 * properly.
 *
 * Pure, so the choices can be tested without a database.
 */

export const PICK_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'beginner', label: 'Beginner' },
  { key: 'fat', label: 'Lose fat' },
  { key: 'muscle', label: 'Muscle' },
  { key: 'home', label: 'At home' },
  { key: 'army', label: 'Army style' },
  { key: 'women', label: 'For women' },
] as const;
export type PickTag = Exclude<(typeof PICK_FILTERS)[number]['key'], 'all'>;

type Entry = { line: string; tags: PickTag[] };

const KNOWN: Record<string, Entry> = {
  'drop-5': { line: 'Weight loss at home', tags: ['fat', 'home'] },
  '30-min-home-program': { line: 'Short bodyweight workouts', tags: ['home'] },
  warfighter: { line: 'Strength and cardio', tags: [] },
  'home-front': { line: 'Full fitness at home', tags: ['home'] },
  'burn-ops': { line: 'Burn fat, no gym', tags: ['fat', 'home'] },
  'the-warpath': { line: 'Built to fight anxiety', tags: [] },
  'alpha-bulk': { line: 'Build muscle in the gym', tags: ['muscle'] },
  'calisthenics-program': { line: 'Bodyweight strength', tags: ['muscle', 'home'] },
  'glute-strength': { line: 'Glutes and legs, made for women', tags: ['muscle', 'women'] },
  valkyrie: { line: 'Strength, made for women', tags: ['muscle', 'women'] },
  'kettlebell-warfare': { line: 'Lean muscle with kettlebells', tags: ['fat', 'muscle'] },
  'forge-of-sparta': { line: 'Strength for over 50s', tags: [] },
  'legion-endurance': { line: 'Run, ruck and lift', tags: ['army'] },
  'sas-selection-fitness-program': { line: 'Army style endurance', tags: ['army'] },
  'rangers-s-u-r-t': { line: 'Ranger style fitness', tags: ['army'] },
  'pj-rescue-swimmer-prep-program': { line: 'Rescue swimmer style', tags: ['army'] },
};

const BY_GOAL: Record<string, Entry> = {
  strength: { line: 'Get stronger', tags: [] },
  hypertrophy: { line: 'Build muscle', tags: ['muscle'] },
  endurance: { line: 'Build endurance', tags: [] },
  'weight-loss': { line: 'Lose fat', tags: ['fat'] },
  general: { line: 'All-round fitness', tags: [] },
};

export interface PickCard {
  id: string;
  name: string;
  href: string;
  imageUrl: string | null;
  line: string;
  /** "Beginner, 4 days a week" */
  meta: string;
  tags: PickTag[];
}

type Source = Pick<Program, 'id' | 'name' | 'level' | 'daysPerWeek'> & Partial<Pick<Program, 'goal' | 'imageUrl' | 'targetGender'>>;

export function pickCard(p: Source, href: string): PickCard {
  const known = KNOWN[slugify(p.name)] ?? BY_GOAL[p.goal ?? ''] ?? BY_GOAL.general;
  const tags = new Set<PickTag>(known.tags);
  if (p.level === 'beginner') tags.add('beginner');
  if (p.targetGender === 'female') tags.add('women');
  const level = p.level ? p.level.charAt(0).toUpperCase() + p.level.slice(1) : '';
  const days = p.daysPerWeek > 0 ? `${p.daysPerWeek} ${p.daysPerWeek === 1 ? 'day' : 'days'} a week` : '';
  return {
    id: p.id, name: p.name, href, imageUrl: p.imageUrl || null,
    line: known.line, meta: [level, days].filter(Boolean).join(', '), tags: [...tags],
  };
}

const LEVEL_ORDER: Record<string, number> = { beginner: 0, intermediate: 1, advanced: 2 };
const KNOWN_ORDER = Object.keys(KNOWN);

/**
 * Easiest first. The people who open this page come from a reel and most have
 * no program at all, so the first card must be one they can do; the admin's
 * default offer can be a selection-style program and is not.
 */
export function pickOrder<T extends Pick<Program, 'name' | 'level'>>(programs: T[]): T[] {
  const rank = (p: T) => { const i = KNOWN_ORDER.indexOf(slugify(p.name)); return i < 0 ? KNOWN_ORDER.length : i; };
  return [...programs].sort((a, b) => (LEVEL_ORDER[a.level] ?? 1) - (LEVEL_ORDER[b.level] ?? 1) || rank(a) - rank(b));
}

/** Two goals on the homepage that are not everyday filters: shown only when a link asks for them. */
const ASKED = [
  { key: 'strength', label: 'Strength', goal: 'strength' },
  { key: 'athletic', label: 'Athletic', goal: 'endurance' },
] as const;

/** The cards for a filter; an unknown filter shows everything. */
export function goalCards<T extends PickCard & { goal?: string }>(cards: T[], key: string): T[] {
  const asked = ASKED.find((a) => a.key === key);
  if (asked) return cards.filter((c) => c.goal === asked.goal);
  return PICK_FILTERS.some((f) => f.key === key && key !== 'all') ? cards.filter((c) => c.tags.includes(key as PickTag)) : cards;
}

/** Only the filters that would show something, plus the one a link asked for. */
export function pickFilters(cards: (PickCard & { goal?: string })[], asked?: string | null): { key: string; label: string }[] {
  return [...PICK_FILTERS, ...ASKED.filter((a) => a.key === asked)]
    .filter((f) => f.key === 'all' || goalCards(cards, f.key).length > 0);
}

/** How far card `i` is from the front of a ring of `n` cards turned to `pos`. */
export function ringOffset(i: number, pos: number, n: number, wraps: boolean): number {
  const d = i - pos;
  return wraps ? ((((d + n / 2) % n) + n) % n) - n / 2 : d;
}

/** The light behind a program's page or card, by kind of program. First match wins. */
const LIGHT: [PickTag, string, string][] = [
  ['women', '#d9489a', '#5a2bb0'], ['army', '#4f9a5a', '#1d4f6e'], ['muscle', '#e0342b', '#5b1a8a'],
  ['fat', '#ff6a1f', '#8a1f5c'], ['home', '#ff9d2e', '#7a3010'], ['beginner', '#ffb02e', '#a03a12'],
];
export function programLight(tags: PickTag[]): [string, string] {
  const l = LIGHT.find(([t]) => tags.includes(t));
  return l ? [l[1], l[2]] : ['#7d5cff', '#b8401c'];
}
