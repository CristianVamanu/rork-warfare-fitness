import { auth } from '@/lib/firebase';
import type { StrengthConfig } from './engine';
import type { WorkoutScore, StrengthProfile, BoardRow } from './server';

/** Browser helpers for the strength API. Types only are imported from the server module. */
export async function strengthCall<T>(path: string, init?: RequestInit): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in');
  const res = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}`, ...(init?.headers ?? {}) } });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Request failed (${res.status})`);
  return res.json() as Promise<T>;
}

export interface RatingRow {
  exerciseId: string; count: number; review: boolean; suspended: boolean;
  best: { score: number; e1rmKg: number | null; weightKg: number; reps: number; bodyweightKg: number | null; at: number; version: number };
  last: { score: number; e1rmKg: number | null; at: number } | null;
  history: Array<{ at: number; score: number; e1rmKg: number | null }>;
}
export interface StrengthMe {
  config: StrengthConfig; profile: StrengthProfile; bodyweightKg: number | null; ratings: RatingRow[];
  positions: { global: { position: number; total: number } | null; country: { position: number; total: number } | null };
  samples: Record<string, number>;
}
export interface BoardPage { rows: Array<BoardRow & { rank: number; me: boolean }>; next: string | null; me: { position: number; total: number } | null }

export const scoreWorkoutRemote = (eventId: string, exercises: unknown, unit: 'kg' | 'lbs', finishedAt: number) =>
  strengthCall<WorkoutScore>('/api/strength/score', { method: 'POST', body: JSON.stringify({ eventId, exercises, unit, finishedAt }) });
export const getStrengthMe = () => strengthCall<StrengthMe>('/api/strength/me');
export const saveStrengthSettings = (patch: { public?: boolean; country?: string | null; notify?: { rankUp: boolean; near: boolean } }) =>
  strengthCall<{ profile: StrengthProfile }>('/api/strength/me', { method: 'POST', body: JSON.stringify(patch) });
export const getBoard = (p: { exercise: string; sex?: string; country?: string; band?: string; after?: string }) => {
  const q = new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][]);
  return strengthCall<BoardPage>(`/api/strength/leaderboard?${q}`);
};

export const RANK_KEYS = ['recruit', 'bronze', 'silver', 'gold', 'platinum', 'diamond', 'elite', 'titan', 'apex'];
/** Rendered badge for a rank index (0 to 8). `sm` is the 160 px thumbnail. */
export const badgeSrc = (rank: number, sm = false) => `/strength/badges/wf_rank_${rank + 1}_${RANK_KEYS[rank]}${sm ? '_sm' : ''}.webp`;

export const flagEmoji = (cc: string | null) => (cc && /^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : '');
export const COUNTRY_CODES = 'AF AL DZ AD AO AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI KH CM CA CV CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HK HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KW KG LA LV LB LS LR LY LI LT LU MG MW MY MV ML MT MR MU MX MD MC MN ME MA MZ MM NA NP NL NZ NI NE NG MK NO OM PK PA PG PY PE PH PL PT PR QA RO RU RW SA SN RS SC SL SG SK SI SO ZA KR ES LK SD SR SE CH SY TW TJ TZ TH TG TT TN TR TM UG UA AE GB US UY UZ VE VN YE ZM ZW'.split(' ');
export function countryName(cc: string): string {
  try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(cc) ?? cc; } catch { return cc; }
}
