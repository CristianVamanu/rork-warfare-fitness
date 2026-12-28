import { exerciseKey } from '../exerciseName';

/** Same rule as docs/demo3d-build/build.py: lower case, no plurals. */
export function demoKey(name: string): string {
  return name.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ')
    .map((w) => (w.length <= 2 || /(ss|us|is)$/.test(w) ? w : /(ss|sh|ch)es$/.test(w) ? w.slice(0, -2) : w.endsWith('s') ? w.slice(0, -1) : w))
    .join(' ');
}

// The old library spells some names "Barebell" and "Dumbell".
export const looseKey = (n: string) => exerciseKey(n.replace(/barebell/gi, 'Barbell').replace(/dumbell/gi, 'Dumbbell'));

/**
 * Finds a library entry by name: the exact name first, then its other names,
 * then the loose match, which ignores "barbell" and "bodyweight". On its own
 * the loose one gave a bodyweight squat the barbell squat's demo.
 */
export function libraryFinder<T extends { name: string; aliases?: string[] }>(library: T[]): (name: string) => T | undefined {
  const exact = new Map<string, T>(), loose = new Map<string, T>();
  const put = (m: Map<string, T>, k: string, v: T) => { if (k && !m.has(k)) m.set(k, v); };
  for (const v of library) put(exact, demoKey(String(v.name ?? '')), v);
  for (const v of library) for (const a of v.aliases ?? []) put(exact, demoKey(String(a)), v);
  for (const v of library) for (const n of [v.name, ...(v.aliases ?? [])]) put(loose, looseKey(String(n ?? '')), v);
  return (name) => exact.get(demoKey(name)) ?? loose.get(looseKey(name));
}
