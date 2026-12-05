import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { MOCK_PROGRAMS, rankPrograms, programServesGoal, programMisfit } from '@/lib/programs';
import { isCoachingProgram } from '@/lib/coachingPrograms';
import { buildProgramMarketing, type ProgramMarketing } from '@/lib/programMarketing';
import { isSessionMinutes, programSessionMinutes } from '@/lib/sessionFit';
import type { Program } from '@/types';

/**
 * The one place a set of quiz answers turns into a program.
 *
 * Two routes need this: the authenticated one that assigns the program at
 * the end of onboarding, and the public one that SHOWS the match before the
 * visitor has an account. If those two ever disagreed, onboarding would
 * promise one program on the signup screen and hand over a different one a
 * second later — which is worse than showing nothing at all.
 *
 * So neither route matches anything itself. There is already precedent for
 * this going wrong in the other direction: the onboarding page used to carry
 * its own copy of the scoring, it fell behind the real one, and it spent a
 * while handing men the women's program. One matcher, no drift.
 *
 * Note the pool rule, which is the subtle part: admin-created public
 * programs REPLACE the built-in seed library rather than joining it. Once an
 * admin has built their own catalogue, the seeds are not a fallback to be
 * mixed in — they are the thing being replaced.
 */

export interface MatchAnswers {
  goal: string;
  experience: string;
  trainingDays: number;
  sex?: string;
  equipment?: string;
  estimatedWeeksToGoal?: number;
  /** Years. Anything outside 13–100 is treated as not given. */
  age?: number;
  /** Minutes the member can train per session: 30, 45, 60 or 90. Anything else is treated as not given. */
  sessionMinutes?: number;
}

/** What a caller shows. Deliberately not the whole program — a phased
 *  program is seventy-odd exercises and a reveal card needs none of them. */
export interface MatchedProgram {
  id: string;
  name: string;
  description: string;
  weeks: number;
  /** No end date (Program.ongoing); `weeks` is then not a length. */
  ongoing?: boolean;
  daysPerWeek: number;
  marketing: ProgramMarketing;
  /** Why it does not suit the answers given ("Needs a full gym"), when it does not. */
  misfit?: string;
  /**
   * Every program, best first: the ones that suit the answers in ranked
   * order, then the rest. Only on the top match. Onboarding lists these and
   * lets the member choose; the first is the recommendation.
   */
  all?: MatchedProgram[];
  /** False when the program is the closest available fit but is not written for the goal asked for. */
  goalMatches?: boolean;
  /** About how long one of its sessions takes, in minutes. Absent when it cannot be estimated. */
  sessionMinutes?: number;
  /**
   * The next-best fits, best first — up to two. Only on the top match.
   *
   * The reveal shows the match large with these small underneath as "also
   * fits you": one tap swaps the selection, the default path is unchanged.
   * A wrong match becomes a tap instead of a paywall, without turning the
   * highest-drop-off screen in the product into a menu.
   */
  alternatives?: MatchedProgram[];
}

/** How many runners-up to offer. Two: a choice, not a catalogue. */
export const ALTERNATIVE_COUNT = 2;

/** The runners-up from a ranking: after the winner, distinct by id. */
export function pickAlternatives(ranked: Program[], n = ALTERNATIVE_COUNT): Program[] {
  const seen = new Set<string>(ranked[0] ? [ranked[0].id] : []);
  const out: Program[] = [];
  for (const p of ranked.slice(1)) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    out.push(p);
    if (out.length >= n) break;
  }
  return out;
}

/** The candidate pool: the admin's own public programs, or the seed library
 *  when they have not created any. */
/** Built by a member for themselves (by hand or with AI): never offered to anyone else. */
export const isPersonalProgram = (p: unknown): boolean => { const x = (p ?? {}) as { visibility?: unknown; ownerId?: unknown }; return x.visibility === 'personal' || (typeof x.ownerId === 'string' && x.ownerId.length > 0); };

export async function programPool(): Promise<Program[]> {
  const app = getAdminApp();
  if (!app) return MOCK_PROGRAMS;
  const snap = await getAdminDb(app).collection('programs').where('isPublic', '==', true).get();
  // 1-to-1 coaching programs are assigned by a trainer, never matched. A
  // published one used to carry isPublic: true, so the query alone let it in.
  // Nor a program a member built for themselves: it is saved private (isPublic
  // false), and this second check keeps it out of onboarding even if that flag
  // were ever wrong on a document.
  const adminPrograms = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Program).filter((p) => !isCoachingProgram(p) && !isPersonalProgram(p));
  return adminPrograms.length > 0 ? adminPrograms : MOCK_PROGRAMS;
}

/** Null only when there is genuinely nothing to match against. */
export async function matchProgram(answers: MatchAnswers): Promise<MatchedProgram | null> {
  const { goal, experience, trainingDays, sex, equipment, estimatedWeeksToGoal, age } = answers;
  const limit = isSessionMinutes(answers.sessionMinutes) ? answers.sessionMinutes : undefined;
  // Sanitised here, once, because the public preview route accepts this
  // from an unauthenticated body. A nonsense age becomes "not given",
  // which excludes nothing.
  const safeAge = typeof age === 'number' && Number.isFinite(age) && age >= 13 && age <= 100 ? age : undefined;
  const pool = await programPool();
  const ranked = rankPrograms(
    pool,
    goal, experience, trainingDays, sex, equipment, estimatedWeeksToGoal, safeAge, limit,
  );
  const program = ranked[0];
  if (!program) return null;

  // The same sales copy the public /programs pages use — hook, stats, who
  // it is for — so a reveal can lead with a line and three numbers instead
  // of the entire coaching description. Third argument is the member's own
  // days per week, so the commitment line is honest for someone training
  // fewer days than the program itself lists.
  const summarise = (p: Program): MatchedProgram => ({
    id: p.id,
    name: p.name,
    description: p.description,
    weeks: p.weeks,
    ...(p.ongoing === true ? { ongoing: true } : {}),
    daysPerWeek: p.daysPerWeek,
    marketing: buildProgramMarketing(p, undefined, trainingDays),
    goalMatches: programServesGoal(p, goal),
    ...(programMisfit(p, sex, equipment, safeAge) ? { misfit: programMisfit(p, sex, equipment, safeAge)! } : {}),
    ...(programSessionMinutes(p) ? { sessionMinutes: programSessionMinutes(p)! } : {}),
  });

  // The programs the matcher set aside, in the order it would have put them.
  const kept = new Set(ranked.map((p) => p.id));
  const rest = pool.filter((p) => !kept.has(p.id));
  const restRanked = rest.length ? rankPrograms(rest, goal, experience, trainingDays, undefined, undefined, estimatedWeeksToGoal, undefined, limit) : [];
  const seen = new Set<string>();
  const all = [...ranked, ...restRanked].filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true))).map(summarise);
  return { ...summarise(program), alternatives: pickAlternatives(ranked).map(summarise), all };
}
