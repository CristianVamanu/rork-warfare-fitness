import { describe, expect, it } from 'vitest';
import type { Exercise, Program } from '@/types';
import swaps from './demo3d/swaps.json';
import { findDemo, with3D, type LibraryItem } from './demo3d/find';
import { exerciseKey } from './exerciseName';
import { houseSwap, oldSwapKeys, withHouseSwaps } from './houseSwaps';
import { firstWeek, withSwaps } from './programSwaps';

const E = (name: string, reps: number | string = 10, x = {}): Exercise => ({ id: name, name, sets: 3, reps, restSeconds: 60, ...x }) as unknown as Exercise;
const P = (...exercises: Exercise[]) => ({ id: 'p', name: 'P', schedule: [{ label: 'A', isRest: false, exercises }] }) as unknown as Program;
const names = (p: Program) => p.schedule![0].exercises!.map((e) => e.name);

describe('accepted 3D replacements', () => {
  it('every replacement has a 3D demo under its new name, and is not replaced again', () => {
    for (const v of Object.values(swaps) as string[][]) for (const [id, n] of [[v[0], v[1]], ...(v[2] ? [[v[2], v[3]]] : [])]) {
      expect(findDemo(n)?.id).toBe(id); expect(houseSwap(E(n)).name).toBe(n);
    }
  });
  it('programs show the new name, sets stay, old cues and clip go', () => {
    const p = withHouseSwaps(P(E('Kettlebell Snatch', '8-12 each arm', { notes: 'Punch through at the top. Superset, part 2, then rest.', videoUrl: 'https://x/a.mp4' }), E('Barbell Squat')));
    expect(p.schedule![0].exercises![0]).toMatchObject({ name: 'Single Arm Dumbbell Snatch', sets: 3, reps: '8-12 each arm', videoUrl: 'demo3d:single-arm-dumbbell-snatch', notes: 'Superset, part 2, then rest.' });
    expect(names(p)[1]).toBe('Barbell Squat');
  });
  it('returns the same program when nothing changes', () => { const p = P(E('Barbell Squat')); expect(withSwaps(p, null)).toBe(p); });
  it('fixes one-sided reps', () => {
    expect(houseSwap(E('Calf Raises', '12-15')).reps).toBe('12-15 each side');
    expect(houseSwap(E('Kettlebell Single-Arm Swing', '8-10 each arm')).reps).toBe('8-10');
    expect(houseSwap(E('Brisk Walk', 45, { isCardio: true })).reps).toBe(45);
  });
  it('does not put the same exercise twice on a day', () => {
    expect(names(withHouseSwaps(P(E('Band Pull-Apart'), E('Face Pull with Band'))))[0]).toBe('Prone Y T Raises');
    expect(names(withHouseSwaps(P(E('Band Pull-Apart'))))[0]).toBe('Band High Face Pull');
    expect(names(withHouseSwaps(P(E('Superman Row with Towel'), E('Superman Hold'))))[0]).toBe('Prone Y T Raises');
  });
  it("a member's own swap still wins, under the old key or the new one", () => {
    const s = { from: 'Kettlebell Press', name: 'Military Press' };
    const now = houseSwap(E('Kettlebell Press')).name;
    for (const k of ['Kettlebell Press', now]) expect(names(withSwaps(P(E('Kettlebell Press')), { [exerciseKey(k)]: s }))).toEqual(['Military Press']);
    expect(oldSwapKeys(now)).toContain(exerciseKey('Kettlebell Press'));
  });
  it('the onboarding cards offer only 3D lifts', () => {
    const lib = with3D<LibraryItem>([]);
    const items = firstWeek(P(E('Barbell Bench Press'), E('Dumbbell Lateral Raise'), E('Barbell Curl'), E('Lat Pulldown'), E('Kettlebell Press'), E('Kettlebell Swing'), E('Leg Extension'), E('Calf Raises')), lib as never)[0].items;
    for (const i of items) { expect(i.videoUrl, i.name).toMatch(/^demo3d:/); for (const o of i.options) { expect(o.videoUrl).toMatch(/^demo3d:/); expect(findDemo(o.name, o.videoUrl)?.id).toBe(o.videoUrl.slice(7)); } }
    console.log(items.map((i) => `${i.name}: ${i.options.map((o) => o.name).join(', ')}`).join('\n'));
  });
});
