/**
 * Pure rules for what a coach may do for a client, shared by the coach
 * routes. No database here, so every rule is tested directly.
 */

export type StaffRole = 'trainer' | 'admin';
export const isStaffRole = (r: unknown): r is StaffRole => r === 'trainer' || r === 'admin';

/** A trainer acts only for members assigned to them; the admin acts for anyone. */
export function mayCoach(callerRole: unknown, callerUid: string, client: { trainerId?: unknown; role?: unknown } | null | undefined): boolean {
  if (!client || (client.role ?? 'user') !== 'user') return false;
  if (callerRole === 'admin') return true;
  return callerRole === 'trainer' && client.trainerId === callerUid;
}

/**
 * Who a member's coach is: the trainer they are assigned to when that account
 * is still staff, otherwise the owner of the install.
 */
export function coachIdFor(member: { trainerId?: unknown }, assignedRole: unknown, ownerId: string | null): string | null {
  if (typeof member.trainerId === 'string' && member.trainerId && isStaffRole(assignedRole)) return member.trainerId;
  return ownerId;
}

/**
 * An application counts as approved only when staff changed it after the
 * member created it. Members cannot update an application, so one written
 * already "approved" still has its creation time as its last change.
 */
export function approvedByReview(status: unknown, createdMs: number | null, updatedMs: number | null): boolean {
  return status === 'approved' && createdMs !== null && updatedMs !== null && updatedMs > createdMs;
}

const num = (v: unknown, lo: number, hi: number): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n >= lo && n <= hi ? Math.round(n) : null;
};

export interface CleanNutrition { calories: number; protein: number; carbs: number; fat: number; coachNotes?: string }
export function cleanNutrition(b: Record<string, unknown>): CleanNutrition | string {
  const calories = num(b.calories, 800, 8000), protein = num(b.protein, 0, 600), carbs = num(b.carbs, 0, 1200), fat = num(b.fat, 0, 400);
  if (calories === null) return 'Calories must be between 800 and 8,000';
  if (protein === null || carbs === null || fat === null) return 'Protein, carbs and fat must be sensible numbers in grams';
  const notes = typeof b.coachNotes === 'string' ? b.coachNotes.trim().slice(0, 1000) : '';
  return { calories, protein, carbs, fat, ...(notes ? { coachNotes: notes } : {}) };
}

export interface CleanGoal { title: string; category: 'strength' | 'weight' | 'workouts' | 'nutrition' | 'custom'; description?: string; targetValue?: number; unit?: string; targetDate?: string }
const CATEGORIES = ['strength', 'weight', 'workouts', 'nutrition', 'custom'] as const;
export function cleanGoal(b: Record<string, unknown>): CleanGoal | string {
  const title = typeof b.title === 'string' ? b.title.trim().slice(0, 120) : '';
  if (title.length < 3) return 'Give the goal a title';
  const category = CATEGORIES.find((c) => c === b.category) ?? 'custom';
  const description = typeof b.description === 'string' ? b.description.trim().slice(0, 500) : '';
  const tv = b.targetValue === undefined || b.targetValue === '' ? undefined : Number(b.targetValue);
  if (tv !== undefined && (!Number.isFinite(tv) || tv <= 0 || tv > 100000)) return 'The target must be a positive number';
  const unit = typeof b.unit === 'string' ? b.unit.trim().slice(0, 20) : '';
  const targetDate = typeof b.targetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.targetDate) ? b.targetDate : '';
  return { title, category, ...(description ? { description } : {}), ...(tv !== undefined ? { targetValue: tv } : {}), ...(unit ? { unit } : {}), ...(targetDate ? { targetDate } : {}) };
}

export function cleanMessage(v: unknown): string | null {
  const t = typeof v === 'string' ? v.trim() : '';
  return t && t.length <= 2000 ? t : null;
}

interface Progress { programName?: string; enrolledAt?: unknown; programStartDate?: string; completedWorkouts?: number; totalWorkouts?: number; lastCompletedDayIndex?: number; keepGoing?: boolean }
/**
 * The profile changes that move a member onto a program, the same ones the
 * app makes when a member or the admin switches program: the program being
 * left keeps its place, and a program being returned to resumes it.
 * `now` and `del` are the database's own "server time" and "remove field".
 */
export function enrolUpdates(
  current: (Progress & { programId?: string }) | undefined,
  saved: Record<string, Progress>,
  program: { id: string; name: string },
  totalWorkouts: number,
  now: unknown, del: unknown, isoNow: string,
): Record<string, unknown> {
  const u: Record<string, unknown> = {};
  if (current?.programId && current.programId !== program.id) {
    u[`programProgress.${current.programId}`] = {
      programName: current.programName ?? '', enrolledAt: current.enrolledAt ?? now,
      ...(current.programStartDate !== undefined ? { programStartDate: current.programStartDate } : {}),
      completedWorkouts: current.completedWorkouts ?? 0, totalWorkouts: current.totalWorkouts ?? 0,
      ...(current.lastCompletedDayIndex !== undefined ? { lastCompletedDayIndex: current.lastCompletedDayIndex } : {}),
      ...(current.keepGoing === true ? { keepGoing: true } : {}),
    };
  }
  const back = program.id === current?.programId ? undefined : saved[program.id];
  u['activeProgram.programId'] = program.id;
  u['activeProgram.programName'] = program.name;
  u['activeProgram.enrolledAt'] = back?.enrolledAt ?? now;
  u['activeProgram.programStartDate'] = back?.programStartDate ?? isoNow;
  u['activeProgram.completedWorkouts'] = back?.completedWorkouts ?? 0;
  u['activeProgram.totalWorkouts'] = totalWorkouts;
  u['activeProgram.lastCompletedDayIndex'] = back?.lastCompletedDayIndex !== undefined ? back.lastCompletedDayIndex : del;
  u['activeProgram.keepGoing'] = back?.keepGoing === true ? true : del;
  if (program.id in saved) u[`programProgress.${program.id}`] = del;
  u.lastActive = now;
  return u;
}
