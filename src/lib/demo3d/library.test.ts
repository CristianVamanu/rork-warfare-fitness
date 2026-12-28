import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { demoStill, demoUrl, findDemo, with3D, type LibraryItem } from './find';
import { libraryFinder } from './key';
import meta from './meta.json';
import { swapOptions } from '../exerciseSwap';

const old: LibraryItem[] = [
  { id: 'a', name: 'Barebell Bench Press', videoUrl: 'https://x/bench.mp4', muscleGroups: ['Chest'] },
  { id: 'b', name: 'Something Nobody Matched', videoUrl: 'https://x/odd.mp4', muscleGroups: ['Chest'] },
];
const lib = with3D<LibraryItem>(old);
describe('3D library', () => {
  it('has every 3D exercise once, and keeps what has no match', () => {
    expect(lib.length).toBe(Object.keys(meta.ex).length + lib.filter((v) => !v.videoUrl!.startsWith('demo3d:')).length);
    expect(new Set(lib.map((v) => v.name)).size).toBe(lib.length);
    expect(lib.find((v) => v.id === 'b')).toEqual(old[1]);
  });
  it('finds each exercise by its own name, and each old name by its hand-made match', () => {
    const find = libraryFinder(lib);
    for (const [id, ex] of Object.entries(meta.ex)) expect(find((ex as unknown as { n: string }).n)?.videoUrl).toBe(demoUrl(id));
    const off = Object.entries(meta.names).filter(([name, id]) => find(name)?.videoUrl !== demoUrl(id)).map(([name, id]) => `${name}: ${id}, got ${find(name)?.videoUrl}`);
    expect(off).toEqual([]);
  });
  it('does not confuse the bodyweight and barbell versions', () => {
    const find = libraryFinder(lib);
    expect(find('Bodyweight Squat')?.videoUrl).not.toBe(find('Barbell Squat')?.videoUrl);
  });
  it('finds the same words in another order, and never a different exercise', () => {
    expect(findDemo('Bench Press (Barbell), heavy')?.id).toBe(findDemo('Barbell Bench Press')?.id);
    expect(findDemo('Max Pull-Ups')?.id).toBe(findDemo('Pull-Ups')?.id);
    for (const n of ['Abs — Exercise of Choice', 'Conditioning Flush', 'Rest', 'Test', 'Bench', 'Sandbag Toss']) expect(findDemo(n), n).toBeNull();
  });
  it('is safe with odd names', () => { expect(findDemo('constructor')).toBeNull(); expect(findDemo('')).toBeNull(); expect(findDemo('', 'demo3d:nope')).toBeNull(); });
  it('offers swaps with a 3D demo', () => {
    const o = swapOptions({ name: 'Barbell Bench Press', muscleGroup: 'Chest' }, lib as never);
    expect(o.length).toBeGreaterThan(3); expect(o.filter((x) => x.videoUrl).length).toBeGreaterThan(3);
  });
  it('a stored clip never beats the 3D one', () => { expect(findDemo('Barbell Bench Press', 'https://x/a.mp4')?.id).toBe('barbell-bench-press'); });
  it.skipIf(!existsSync('public/demo3d'))('has the files for each one', () => {
    for (const id of Object.keys(meta.ex)) for (const f of [`clips/${id}-male.bin`, `clips/${id}-female.bin`, `still/${id}.webp`]) expect(existsSync(`public/demo3d/${f}`), f).toBe(true);
    expect(demoStill('plank')).toMatch(/^\/demo3d\/still\/plank\.webp\?v=/);
  });
});
