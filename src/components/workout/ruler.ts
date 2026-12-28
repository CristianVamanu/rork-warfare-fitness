/** The maths behind the weight ruler, kept apart from drawing so it can be tested. */

/** How long a flick keeps rolling, in seconds. */
export const GLIDE = 0.32;

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
export const tidy = (v: number) => Math.round(v * 100) / 100;

/** Nearest tick to where a flick would come to rest. `speed` is in units per second. */
export function restingTick(at: number, speed: number, step: number, max: number): number {
  return tidy(clamp(Math.round((at + speed * GLIDE) / step) * step, 0, Math.floor(max / step) * step));
}

/** What was crossed on the way from one place to another: nothing, a tick, or a big numbered one. */
export function crossed(from: number, to: number, step: number, major: number): 'none' | 'tick' | 'major' {
  const n = (v: number, s: number) => Math.floor(v / s + 1e-6);
  if (n(from, major) !== n(to, major)) return 'major';
  return n(from, step) !== n(to, step) ? 'tick' : 'none';
}
