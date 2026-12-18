/**
 * Checks an imported program file before it is loaded into the builder.
 * Returns a readable problem, or null when the file can be loaded.
 * Nothing here saves anything: the admin reviews the draft and saves it.
 */
function dayProblem(d: unknown, where: string): string | null {
  if (!d || typeof d !== 'object') return `${where} is not a day object`;
  const day = d as { isRest?: unknown; exercises?: unknown };
  if (day.exercises !== undefined && !Array.isArray(day.exercises)) return `${where}: exercises must be a list`;
  const exs = (day.exercises as unknown[] | undefined) ?? [];
  if (!day.isRest && exs.length === 0) return `${where} is a training day with no exercises`;
  for (let i = 0; i < exs.length; i++) {
    const e = exs[i] as { name?: unknown; sets?: unknown; reps?: unknown } | null;
    const at = `${where}, exercise ${i + 1}`;
    if (!e || typeof e !== 'object') return `${at} is not an exercise object`;
    if (typeof e.name !== 'string' || !e.name.trim()) return `${at} has no name`;
    if (!(Number(e.sets) >= 1)) return `${at} (${e.name}) needs sets of 1 or more`;
    if (e.reps === undefined || e.reps === null || String(e.reps).trim() === '') return `${at} (${e.name}) has no reps`;
  }
  return null;
}

function scheduleProblem(s: unknown, where: string): string | null {
  if (!Array.isArray(s) || s.length !== 7) return `${where} schedule must list 7 days (Mon to Sun)`;
  for (let i = 0; i < 7; i++) {
    const p = dayProblem(s[i], `${where} day ${i + 1}`);
    if (p) return p;
  }
  return null;
}

export function programFileProblem(p: unknown): string | null {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return 'The file must contain one program object';
  const prog = p as Record<string, unknown>;
  if (typeof prog.name !== 'string' || !prog.name.trim()) return 'The program has no name';
  const weeks = Number(prog.weeks);
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 52) return 'weeks must be a whole number from 1 to 52';
  const dpw = Number(prog.daysPerWeek);
  if (!Number.isInteger(dpw) || dpw < 1 || dpw > 7) return 'daysPerWeek must be from 1 to 7';
  const phases = prog.phases;
  if (phases !== undefined && !Array.isArray(phases)) return 'phases must be a list';
  if (Array.isArray(phases) && phases.length > 0) {
    for (let i = 0; i < phases.length; i++) {
      const ph = phases[i] as Record<string, unknown> | null;
      const where = `Phase ${i + 1}`;
      if (!ph || typeof ph !== 'object') return `${where} is not a phase object`;
      const s = Number(ph.startWeek), e = Number(ph.endWeek);
      if (!Number.isInteger(s) || !Number.isInteger(e) || s < 1 || e < s || e > weeks) return `${where} weeks must run within 1 to ${weeks}`;
      const sp = scheduleProblem(ph.schedule, where);
      if (sp) return sp;
    }
    return null;
  }
  return scheduleProblem(prog.schedule, 'The');
}
