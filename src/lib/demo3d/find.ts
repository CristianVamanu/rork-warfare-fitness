import meta from './meta.json';
import { demoKey } from './key';

/** Where the 3D files are, and which edition: a new edition gets new addresses, so phones can keep files for good. */
export const DEMO_FILES = '/demo3d';
export const DEMO_EDITION = '61230a8b';

export interface DemoCue { id: string; region: string; mistake: string; label: string; tip: string }
export interface Demo { id: string; name: string; muscles: [string, number][]; cues: DemoCue[] }

interface Entry { n: string; m: [string, number][]; x: [string, string, string, string, string][]; g: string[]; k: string[]; a: string[] }
const names = meta.names as Record<string, string>;
const all = meta.ex as unknown as Record<string, Entry>;

/**
 * A 3D demo travels through the app the way a clip does: in `videoUrl`, as
 * "demo3d:<id>". Everything that asks "is there a demo, and is it the same
 * one?" keeps working; only the parts that show it need to know (ExerciseDemo).
 */
const SCHEME = 'demo3d:';
export const demoUrl = (id: string) => SCHEME + id;
export const isDemoUrl = (url?: string | null): url is string => !!url && url.startsWith(SCHEME);
export const demoStill = (id: string) => `${DEMO_FILES}/still/${id}.webp?v=${DEMO_EDITION}`;

const make = (id: string): Demo | null => {
  const ex = Object.hasOwn(all, id) ? all[id] : undefined;
  return ex ? { id, name: ex.n, muscles: ex.m, cues: ex.x.map(([mistakeId, region, mistake, label, tip]) => ({ id: mistakeId, region, mistake, label, tip })) } : null;
};

// For names nobody has matched by hand: the same words in another order, or with
// how-to-do-it words around them ("Max Pull-Ups (AMRAP)"). Two exercises with
// the same words (left over from different orders) match neither.
const NOISE = /\b(max|amrap|emom|ladder|timed|test|heavy|light|slow|strict|superset|finisher|warm up|warmup)\b/g;
const bag = (key: string) => key.split(' ').filter(Boolean).sort().join(' ');
let bags: Map<string, string | null> | undefined;
function byWords(name: string): string | undefined {
  if (!bags) {
    bags = new Map();
    for (const [k, id] of Object.entries(names)) { const b = bag(k); bags.set(b, bags.has(b) && bags.get(b) !== id ? null : id); }
  }
  for (const n of [name, name.replace(/\(.*?\)/g, ' ')]) for (const k of [demoKey(n), demoKey(demoKey(n).replace(NOISE, ' '))]) { const id = k && bags.get(bag(k)); if (id) return id; }
  return undefined;
}

/** The id of the 3D demo for this name: the hand-made match, else the same words. */
export const demoIdFor = (name: string): string | undefined => { const k = demoKey(name); return Object.hasOwn(names, k) ? names[k] : byWords(name); };

/** How a name got its demo: matched by hand, or only by having the same words. */
export const demoMatch = (name: string): 'hand' | 'words' | null => (Object.hasOwn(names, demoKey(name)) ? 'hand' : byWords(name) ? 'words' : null);

/** The equipment of the matched exercise; empty when there is no match. */
export const demoKit = (name: string): string[] => { const id = demoIdFor(name); return id ? all[id].k : []; };

/** The 3D demo for an exercise, by name, or by the demo it carries. Only hand-checked matches: a wrong demo is worse than none. */
export function findDemo(name?: string, url?: string | null): Demo | null {
  const id = (name && demoIdFor(name)) || (isDemoUrl(url) ? url.slice(SCHEME.length) : undefined);
  return id ? make(id) : null;
}

export interface LibraryItem { id?: string; name: string; aliases?: string[]; muscleGroups?: string[]; equipment?: string[]; videoUrl?: string; thumbnailUrl?: string }

/** Cut-off names in the old library that say no exercise. Nothing uses them. */
const NOT_ONE = new Set(['dumbbell single leg', 'stretching seated', 'stretching single', 'stretching sitting', 'stretching slope']);

/**
 * The exercise library members see: the 3D exercises, plus the entries of the
 * old video library that have no 3D match yet. An old entry with a match
 * becomes another name for the 3D one, so programs, swaps and searches that
 * use the old name still find it. The stored library is not changed.
 */
export function with3D<T extends LibraryItem>(old: T[]): T[] {
  const extra = new Map<string, string[]>();
  const rest: T[] = [];
  for (const v of old) {
    const id = demoIdFor(String(v.name ?? ''));
    if (!id) { if (!NOT_ONE.has(demoKey(String(v.name ?? '')))) rest.push(v); continue; }
    extra.set(id, [...(extra.get(id) ?? []), v.name, ...(v.aliases ?? []).filter((a) => { const other = demoIdFor(String(a)); return !other || other === id; })]);
  }
  const solid = Object.entries(all).map(([id, ex]) => ({
    id: demoUrl(id), name: ex.n, aliases: [...new Set([...ex.a, ...(extra.get(id) ?? [])])].filter((a) => a !== ex.n),
    muscleGroups: ex.g, equipment: ex.k, videoUrl: demoUrl(id), thumbnailUrl: demoStill(id), uploadedAt: null, uploadedBy: 'demo3d',
  }) as unknown as T);
  return [...solid, ...rest].sort((a, b) => a.name.localeCompare(b.name));
}
