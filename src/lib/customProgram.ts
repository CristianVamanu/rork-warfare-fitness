/**
 * A member's own program ("Build Your Own"): what they may enter, checked
 * the same way in the builder and on the server. Stored in `programs` with
 * visibility 'personal' and ownerId, which the rest of the app already
 * understands: it never appears in anyone else's list, and once enrolled it
 * is tracked exactly like a library program (progress, streaks, XP, ranks).
 */
export interface CustomExercise {
  name: string; sets: number; reps: number; restSeconds: number;
  /** Top of a rep range ("8-10" is reps 8, repsMax 10). Absent for a single number. */
  repsMax?: number;
}
export interface CustomDay { label: string; isRest: boolean; exercises: CustomExercise[] }
export interface CustomProgramInput { name: string; weeks: number; schedule: CustomDay[]; /** No end date: the week repeats for as long as the member trains. */ ongoing?: boolean }

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const MAX_CUSTOM_PROGRAMS = 10;
export const MAX_EXERCISES_PER_DAY = 15;

export const blankExercise = (): CustomExercise => ({ name: '', sets: 3, reps: 10, restSeconds: 90 });
export const blankWeek = (): CustomDay[] => DAY_NAMES.map(() => ({ label: '', isRest: true, exercises: [] }));

const int = (v: unknown, lo: number, hi: number, fallback: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback; };
const text = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Cleans one exercise; null when it has no name. */
export function cleanExercise(e: Partial<CustomExercise> | undefined): CustomExercise | null {
  const name = text(e?.name, 60);
  if (name.length < 2) return null;
  const reps = int(e?.reps, 1, 100, 10);
  const top = e?.repsMax == null ? 0 : int(e.repsMax, 1, 100, 0);
  return { name, sets: int(e?.sets, 1, 10, 3), reps, ...(top > reps ? { repsMax: top } : {}), restSeconds: int(e?.restSeconds, 0, 600, 90) };
}

/** "8", or "8–10" for a range. */
export const repsText = (e: Pick<CustomExercise, 'reps' | 'repsMax'>) => (e.repsMax && e.repsMax > e.reps ? `${e.reps}–${e.repsMax}` : String(e.reps));

/** Reads what a program document stored back into the builder: a number, or a range written as "8-10". */
export function readReps(v: unknown): { reps: number; repsMax?: number } {
  const m = /^\s*(\d+)\s*[-–]\s*(\d+)/.exec(String(v ?? ''));
  if (m) { const lo = Number(m[1]), hi = Number(m[2]); return hi > lo ? { reps: lo, repsMax: hi } : { reps: lo || 10 }; }
  return { reps: Number(v) || 10 };
}

/** Cleans what was entered and lists what is wrong. `value` is safe to store when `problems` is empty. */
export function cleanCustomProgram(input: unknown): { value: CustomProgramInput; problems: string[] } {
  const src = (input ?? {}) as Partial<CustomProgramInput>;
  const problems: string[] = [];
  const name = text(src.name, 60);
  if (name.length < 3) problems.push('Give your program a name of at least 3 characters.');
  const weeks = int(src.weeks, 1, 52, 8);
  const days = Array.isArray(src.schedule) ? src.schedule : [];
  const schedule: CustomDay[] = DAY_NAMES.map((dayName, i) => {
    const d = (days[i] ?? {}) as Partial<CustomDay>;
    const exercises = (Array.isArray(d.exercises) ? d.exercises : []).map(cleanExercise).filter((e): e is CustomExercise => !!e).slice(0, MAX_EXERCISES_PER_DAY);
    const isRest = d.isRest === true || exercises.length === 0;
    if (d.isRest === false && exercises.length === 0) problems.push(`${dayName} is a training day but has no exercises. Add one or mark it as rest.`);
    return { label: isRest ? 'Rest' : text(d.label, 30) || `${dayName} workout`, isRest, exercises: isRest ? [] : exercises };
  });
  if (!schedule.some((d) => !d.isRest)) problems.push('Add at least one training day.');
  // Ongoing stores 52 weeks, as the admin builder does: the number is only
  // there for code that predates the flag and is never shown as a length.
  const ongoing = src.ongoing === true;
  return { value: { name, weeks: ongoing ? 52 : weeks, schedule, ...(ongoing ? { ongoing: true } : {}) }, problems };
}

/** The `programs` document fields for a member's program. */
export function customProgramDoc(v: CustomProgramInput, uid: string) {
  // A range is stored the way library programs write it ("8-10"): the
  // session screen and program pages already read reps as number or text.
  const withIds = v.schedule.map((d, di) => ({ ...d, exercises: d.exercises.map(({ repsMax, ...e }, ei) => ({ id: `d${di}e${ei}`, ...e, ...(repsMax && repsMax > e.reps ? { reps: `${e.reps}-${repsMax}` } : {}) })) }));
  const daysPerWeek = withIds.filter((d) => !d.isRest).length;
  return {
    name: v.name, description: 'Built by you.', level: 'intermediate', goal: 'general', weeks: v.weeks, daysPerWeek,
    // Always written, so turning it off on an edit clears it (the save merges).
    ongoing: v.ongoing === true, cycleWeeks: v.ongoing === true ? 1 : null,
    schedule: withIds, exercises: withIds.find((d) => !d.isRest)?.exercises ?? [],
    createdBy: uid, ownerId: uid, visibility: 'personal', isPublic: false,
  };
}
