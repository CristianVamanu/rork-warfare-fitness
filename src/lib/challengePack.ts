/**
 * What is printed on a challenge's foil pack.
 *
 * The packs are the Ripz packs in seven colours with the label left blank
 * and the words laid on it by the app, so any challenge an admin creates
 * gets its own pack with no artwork to make. The label is two lines: the
 * first is `big` + `mid` ("100 push-ups a day"), the second is `small`
 * ("Challenge pack"). The admin can set the colour and the words; any they
 * leave empty are worked out here from the title and the brief. Pure.
 */
import type { Challenge, PackColor } from '@/types';

export const PACK_COLORS: Record<PackColor, [string, string, string]> = {
  gold: ['#FFC65A', '#F5A623', '#B86A08'],
  blue: ['#7CC4FF', '#2F8BFF', '#0B4FB3'],
  green: ['#8CF0B0', '#27C46B', '#0C7A3C'],
  red: ['#FF9A8A', '#F0472F', '#A31A0A'],
  purple: ['#D0A6FF', '#9052F0', '#5320A8'],
  teal: ['#7FF3E0', '#14B8A6', '#0B6B63'],
  steel: ['#F1F4F8', '#AEB7C2', '#5F6B78'],
};
export const PACK_COLOR_IDS = Object.keys(PACK_COLORS) as PackColor[];
export const isPackColor = (v: unknown): v is PackColor => typeof v === 'string' && v in PACK_COLORS;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export interface PackPrint { color: PackColor; big: string; mid: string; small: string }

type PackSource = Pick<Challenge, 'id' | 'title'> & Partial<Pick<Challenge, 'brief' | 'category' | 'pack' | 'kind' | 'days'>>;

export function packPrint(c: PackSource): PackPrint {
  const p = c.pack ?? {};
  const color = isPackColor(p.color) ? p.color : PACK_COLOR_IDS[hash(c.id || c.title) % (PACK_COLOR_IDS.length - 1)];
  let big = (p.big ?? '').trim(), mid = (p.mid ?? '').trim();
  if (!big) {
    if (c.kind === 'daily' && c.days) { big = String(c.days); mid = mid || 'days'; }
    else {
      // "60 press-ups in two minutes" → 60 / press-ups
      const m = `${c.brief ?? ''}`.match(/(\d[\d,.:]*)\s+([A-Za-z][A-Za-z-]{2,})/) ?? c.title.match(/(\d[\d,.:]*)\s+([A-Za-z][A-Za-z-]{2,})/);
      if (m) { big = m[1]; mid = mid || m[2]; }
      else {
        const words = c.title.trim().split(/\s+/);
        big = words.slice(0, 2).join(' ');
        mid = mid || words.slice(2, 4).join(' ');
      }
    }
  }
  // The second label line. Left empty it reads as the Ripz packs do.
  const small = (p.small ?? '').trim() || 'Challenge pack';
  return { color, big: big.slice(0, 18), mid: mid.slice(0, 24), small: small.slice(0, 28) };
}

let warmed = false;
/**
 * Fetches the pack artwork ahead of the wheel, once per visit: the small
 * fronts and the backs of all seven colours. Called when the member reaches
 * Community, so by the time they open Challenges the packs are already in
 * the browser and appear with the wheel instead of popping in one by one.
 */
export function warmPackArt(): void {
  if (warmed || typeof window === 'undefined') return;
  warmed = true;
  const go = () => {
    for (const c of PACK_COLOR_IDS) for (const kind of ['_blank_sm', '_back']) { const im = new Image(); im.decoding = 'async'; im.src = `/ripz/${c}${kind}.webp`; }
  };
  const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
  if (idle) idle(go, { timeout: 1500 }); else window.setTimeout(go, 300);
}
