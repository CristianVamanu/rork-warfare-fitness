import type { ChallengeResultType } from '@/types';

/**
 * Turns a result into a number the board can sort. Time is "mm:ss" or
 * "h:mm:ss" to seconds; everything else is the first number in the text.
 * Returns undefined when nothing parses, and the entry still saves — an
 * unsortable result is a board problem, not a reason to lose someone's
 * submission. Pure: shared by the browser and the server routes.
 */
export function parseResultValue(type: ChallengeResultType, text: string): number | undefined {
  const t = text.trim();
  if (!t) return undefined;
  if (type === 'done') return 1;
  if (type === 'time') {
    const parts = t.split(':').map((p) => Number(p));
    if (parts.some((n) => Number.isNaN(n))) return undefined;
    return parts.reduce((acc, n) => acc * 60 + n, 0);
  }
  const m = t.replace(',', '.').match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : undefined;
}

/** "52" → "52 reps"; a time or a typed unit is left as it is. */
export function resultLine(type: ChallengeResultType, result: string): string {
  const r = result.trim();
  if (type === 'done') return 'Finished';
  if (type === 'time' || /[a-z]/i.test(r)) return r;
  return `${r} ${type === 'reps' ? 'reps' : type === 'load' ? 'kg' : 'km'}`;
}
