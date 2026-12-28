import meta from './meta.json';

export interface DemoCue { id: string; region: string; mistake: string; label: string; tip: string }
export interface Demo { id: string; muscles: [string, number][]; cues: DemoCue[] }

/** Same rule as the matching list in docs/demo3d-build: lower case, no plurals. */
function key(name: string): string {
  return name.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ')
    .map((w) => (w.length <= 2 || /(ss|us|is)$/.test(w) ? w : /(ss|sh|ch)es$/.test(w) ? w.slice(0, -2) : w.endsWith('s') ? w.slice(0, -1) : w))
    .join(' ');
}

const names = meta.names as Record<string, string>;
const all = meta.ex as unknown as Record<string, { m: [string, number][]; x: [string, string, string, string, string][] }>;

/** The 3D demo for an exercise. Only hand-checked matches: a wrong demo is worse than none. */
export function findDemo(name: string): Demo | null {
  const id = names[key(name)];
  const ex = id ? all[id] : undefined;
  if (!ex) return null;
  return { id, muscles: ex.m, cues: ex.x.map(([mistakeId, region, mistake, label, tip]) => ({ id: mistakeId, region, mistake, label, tip })) };
}
