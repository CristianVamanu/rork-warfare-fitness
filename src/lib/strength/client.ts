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
  demos?: Record<string, string>;
}
export interface BoardPage { rows: Array<BoardRow & { rank: number; me: boolean; verified?: boolean; gain30?: number | null }>; next: string | null; me: { position: number; total: number } | null }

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
/** Rendered badge for a rank index (0 to 8): 1024 px, or the 320 px thumbnail when `sm`. */
/** Bump when the badge art is re-rendered: the files keep their names, so this is what makes phones fetch the new ones. */
export const BADGE_ART = 2;
export const badgeSrc = (rank: number, sm = false) => `/strength/badges/wf_rank_${rank + 1}_${RANK_KEYS[rank]}${sm ? '_sm' : ''}.webp?v=${BADGE_ART}`;

export const flagEmoji = (cc: string | null) => (cc && /^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : '');
export const COUNTRY_CODES = 'AF AL DZ AD AO AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI KH CM CA CV CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HK HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KW KG LA LV LB LS LR LY LI LT LU MG MW MY MV ML MT MR MU MX MD MC MN ME MA MZ MM NA NP NL NZ NI NE NG MK NO OM PK PA PG PY PE PH PL PT PR QA RO RU RW SA SN RS SC SL SG SK SI SO ZA KR ES LK SD SR SE CH SY TW TJ TZ TH TG TT TN TR TM UG UA AE GB US UY UZ VE VN YE ZM ZW'.split(' ');
export function countryName(cc: string): string {
  try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(cc) ?? cc; } catch { return cc; }
}

export interface HistoryRow { at: number; score: number; e1rmKg: number | null; bodyweightKg: number | null; weightKg: number; reps: number; rir: number | null; version: number }
export const getStrengthHistory = (exercise: string) => strengthCall<{ rows: HistoryRow[] }>(`/api/strength/history?exercise=${exercise}`);

export interface FriendRow { uid: string; me: boolean; name: string; photo: string | null; sex: string | null; band: string | null; score: number | null; rank: number | null; gain30: number | null; version: number | null }
export const getFriends = (exercise: string) => strengthCall<{ rows: FriendRow[]; version: number; friendCount: number }>(`/api/strength/friends?exercise=${exercise}`);
export const friendAction = (body: { action: 'code' } | { action: 'add'; code: string } | { action: 'remove'; uid: string }) =>
  strengthCall<{ code?: string; ok?: boolean; name?: string }>('/api/strength/friends', { method: 'POST', body: JSON.stringify(body) });

export interface ChallengeView {
  id: string; title: string; type: 'improvement' | 'highest' | 'rankups' | 'three_lift'; exerciseId: string | null; startAt: number; endAt: number; teamOf: string | null;
  state: 'upcoming' | 'live' | 'ended'; entrants: number; canDelete: boolean;
  top: Array<{ uid: string; name: string; photo: string | null; value: number; place: number; me: boolean }>;
  me: { value: number; review: boolean; joinedAt: number; baseline: number | null; best: Record<string, number>; rankUps: number; set?: { weightKg: number; reps: number } | null } | null;
}
export const getChallenges = () => strengthCall<{ challenges: ChallengeView[]; canCreate: 'any' | 'team' | null; lifts: Array<{ id: string; name: string }>; models: import('./engine').ExerciseModel[]; ranks: import('./engine').RankDef[]; me: { name: string; photo: string | null } }>('/api/strength/challenges');
export const challengeAction = (body: Record<string, unknown>) => strengthCall<{ ok?: boolean; id?: string }>('/api/strength/challenges', { method: 'POST', body: JSON.stringify(body) });

export interface TeamClient {
  uid: string; name: string; photo: string | null; overall: number | null; overallRank: number | null; lastRatedAt: number | null;
  lifts: Array<{ exerciseId: string; score: number; rank: number; bestAt: number; e1rmKg: number | null; gain30: number | null; gain90: number | null; recordIn30: boolean }>;
}
export const getTeam = () => strengthCall<{ clients: TeamClient[]; lifts: Array<{ id: string; name: string }>; ranks: string[] }>('/api/strength/team');

/** Challenge medal for a finishing place (1 to 3). */
export const challengeBadgeSrc = (place: number, sm = false) => `/strength/badges/wf_challenge_${Math.min(3, Math.max(1, place))}${sm ? '_sm' : ''}.webp?v=${BADGE_ART}`;
