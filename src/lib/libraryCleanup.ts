/**
 * Turns a library cleanup file into the exact changes to make, checked against
 * the library as it is right now. Each step names a clip by its video link and
 * the name it had when the file was written; a clip that has since been
 * renamed, removed or re-uploaded is skipped rather than guessed at.
 * Removing an entry here never deletes its video file, because saved programs
 * link to the file directly.
 */
export interface CleanupOp {
  videoUrl: string;
  was: string;
  action: 'update' | 'delete';
  name?: string;
  muscleGroups?: string[];
  aliases?: string[];
}
export interface LibraryRow { id: string; name: string; videoUrl: string }
export interface CleanupPlan {
  deletes: { id: string; name: string }[];
  updates: { id: string; from: string; name: string; muscleGroups: string[]; aliases: string[] }[];
  skipped: number;
}

const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === 'string');

export function cleanupFileProblem(file: unknown): string | null {
  const ops = (file as { ops?: unknown } | null)?.ops;
  if (!Array.isArray(ops) || ops.length === 0) return 'This is not a library cleanup file';
  for (const o of ops as Partial<CleanupOp>[]) {
    if (!o || typeof o.videoUrl !== 'string' || typeof o.was !== 'string') return 'The cleanup file has a step with no clip';
    if (o.action === 'delete') continue;
    if (o.action !== 'update' || typeof o.name !== 'string' || !o.name.trim() || !strings(o.muscleGroups) || !strings(o.aliases)) {
      return `The cleanup file has a broken step for "${o.was}"`;
    }
  }
  return null;
}

export function planCleanup(ops: CleanupOp[], library: LibraryRow[]): CleanupPlan {
  const byUrl = new Map(library.map((r) => [r.videoUrl, r]));
  const plan: CleanupPlan = { deletes: [], updates: [], skipped: 0 };
  const seen = new Set<string>();
  for (const o of ops) {
    const row = byUrl.get(o.videoUrl);
    if (!row || row.name !== o.was || seen.has(row.id)) { plan.skipped++; continue; }
    seen.add(row.id);
    if (o.action === 'delete') plan.deletes.push({ id: row.id, name: row.name });
    else plan.updates.push({ id: row.id, from: row.name, name: o.name!.trim(), muscleGroups: o.muscleGroups!, aliases: o.aliases! });
  }
  return plan;
}
