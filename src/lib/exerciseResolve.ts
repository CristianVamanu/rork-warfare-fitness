/**
 * Keeps only the AI's picks that name a real library exercise, so a made-up
 * or misspelt name can never attach a video. Input: the AI's
 * { "program name": "library name" | null } answer and the library.
 */
export interface LibEntry { name: string; videoUrl: string }
export function validPicks(asked: string[], picks: unknown, library: LibEntry[]): Record<string, LibEntry> {
  const byName = new Map(library.filter((l) => l.videoUrl).map((l) => [l.name.toLowerCase().trim(), l]));
  const out: Record<string, LibEntry> = {};
  if (!picks || typeof picks !== 'object') return out;
  for (const q of asked) {
    const v = (picks as Record<string, unknown>)[q];
    if (typeof v !== 'string') continue;
    const hit = byName.get(v.toLowerCase().trim());
    if (hit) out[q] = hit;
  }
  return out;
}
