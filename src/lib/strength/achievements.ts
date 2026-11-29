import type { StrengthConfig } from './engine';
import { rankIndex } from './engine';

/** Strength achievements. Separate from ranks: some reward showing up, most reward being strong. */
/** `badge` is the rank badge (0 Recruit … 8 Apex) shown for it, so each one looks different. */
export interface StrengthAchievement { id: string; name: string; desc: string; badge: number }
export const STRENGTH_ACHIEVEMENTS: StrengthAchievement[] = [
  { id: 'first_blood', name: 'First Lift', desc: 'Log your first qualifying working set.', badge: 0 },
  { id: 'first_rank', name: 'First Rank', desc: 'Reach Bronze or higher in any lift.', badge: 1 },
  { id: 'rank_up', name: 'Rank Up', desc: 'Move into a higher strength tier.', badge: 2 },
  { id: 'iron_will', name: 'Iron Will', desc: 'Beat your own best rating in a lift.', badge: 4 },
  { id: 'triple_threat', name: 'Triple Threat', desc: 'Reach Gold or higher in bench press, squat and deadlift.', badge: 3 },
  { id: 'elite_status', name: 'Elite Status', desc: 'Reach Elite in three ranked lifts.', badge: 6 },
  { id: 'apex_predator', name: 'Apex Predator', desc: 'Reach Apex in a ranked lift.', badge: 8 },
  { id: 'consistency', name: 'Consistency', desc: 'Log ranked sets in four different weeks.', badge: 5 },
];

export interface AchievementState { bests: Record<string, number>; rankUps: number; prs: number; weeks: string[]; sets: number }

/** Ids earned for this state. Pure, so it is tested without a database. */
export function earnedAchievements(s: AchievementState, cfg: StrengthConfig): string[] {
  const ranks = Object.fromEntries(Object.entries(s.bests).map(([k, v]) => [k, rankIndex(v, cfg.ranks)]));
  const at = (min: number) => Object.values(ranks).filter((r) => r >= min).length;
  const out: string[] = [];
  if (s.sets > 0) out.push('first_blood');
  if (at(1) > 0) out.push('first_rank');
  if (s.rankUps > 0) out.push('rank_up');
  if (s.prs > 0) out.push('iron_will');
  if (['bench', 'squat', 'deadlift'].every((k) => (ranks[k] ?? -1) >= 3)) out.push('triple_threat');
  if (at(6) >= 3) out.push('elite_status');
  if (at(8) >= 1) out.push('apex_predator');
  if (new Set(s.weeks).size >= 4) out.push('consistency');
  return out;
}

/** ISO-style week key, e.g. "2026-W48". */
export function weekKey(d: Date): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return `${t.getUTCFullYear()}-W${String(Math.ceil(((t.getTime() - y0.getTime()) / 86400000 + 1) / 7)).padStart(2, '0')}`;
}
