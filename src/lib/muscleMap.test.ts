import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { MUSCLES } from './muscleRecovery';
import { MUSCLE_REGIONS, REGION_ID_STEP, REGION_SLOTS, SELECT_COLOUR, hexToRgb, muscleOfRegion, regionColourArray, regionPulseArray, regionSelectArray, regionsOfMuscle } from './muscleMap';

/** The red channel of an 8-bit RGB or RGBA PNG (what the bake writes), decoded here so the test needs no image library. */
function redChannel(file: Buffer): Uint8Array {
  let o = 8, width = 0, height = 0, channels = 3; const idat: Buffer[] = [];
  while (o < file.length) {
    const len = file.readUInt32BE(o), type = file.toString('ascii', o + 4, o + 8), data = file.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); if (data[8] !== 8 || data[12] !== 0) throw new Error('unsupported PNG'); channels = data[9] === 6 ? 4 : data[9] === 2 ? 3 : (() => { throw new Error('unsupported PNG colour type'); })(); }
    if (type === 'IDAT') idat.push(data);
    o += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat)), stride = width * channels, out = new Uint8Array(width * height);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? line[x - channels] : 0, b = prev[x], c = x >= channels ? prev[x - channels] : 0;
      const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
      line[x] = (line[x] + (f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? b : c) : 0)) & 255;
    }
    for (let x = 0; x < width; x++) out[y * width + x] = line[x * channels];
    prev = line;
  }
  return out;
}

const dir = join(process.cwd(), 'public', 'progress');
const FIGURES = ['male', 'female'] as const;

describe('muscle regions: the table', () => {
  it('gives every region a unique number that fits the shader arrays', () => {
    const ids = MUSCLE_REGIONS.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) { expect(id).toBeGreaterThan(0); expect(id).toBeLessThan(REGION_SLOTS); expect(id * REGION_ID_STEP).toBeLessThanOrEqual(255); }
  });
  it('covers every tracked muscle, so none is left without a place on the body', () => {
    for (const m of MUSCLES) expect(regionsOfMuscle(m).length, m).toBeGreaterThan(0);
  });
  it('gives every region a real colour: never white, never near-white, never unset', () => {
    for (const r of MUSCLE_REGIONS) {
      expect(r.colour, r.key).toMatch(/^#[0-9A-Fa-f]{6}$/);
      const [red, green, blue] = hexToRgb(r.colour);
      expect(Math.min(red, green, blue), `${r.key} is too close to white`).toBeLessThan(0.7);
    }
    const arr = regionColourArray();
    for (const r of MUSCLE_REGIONS) expect(arr[r.id * 3] + arr[r.id * 3 + 1] + arr[r.id * 3 + 2], r.key).toBeGreaterThan(0);
  });
  it('maps a region number back to its muscle, and 0 or an unknown number to nothing', () => {
    expect(muscleOfRegion(1)).toBe('chest'); expect(muscleOfRegion(2)).toBe('back'); expect(muscleOfRegion(13)).toBe('core');
    expect(muscleOfRegion(0)).toBeNull(); expect(muscleOfRegion(15)).toBeNull();
  });
});

describe('glutes: present, selectable, and quiet until tapped', () => {
  const glutes = MUSCLE_REGIONS.find((r) => r.muscle === 'glutes')!;
  it('exist as a region and are neutral graphite, not a bright colour', () => {
    expect(glutes).toBeDefined(); expect(glutes.neutral).toBe(true);
    const [r, g, b] = hexToRgb(glutes.colour);
    expect(Math.max(r, g, b)).toBeLessThan(0.3); expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(0.05);
  });
  it('never pulse, even when the data says they are fully fatigued', () => {
    const p = regionPulseArray({ glutes: 1, quads: 1 });
    expect(p[glutes.id]).toBe(0); expect(p[MUSCLE_REGIONS.find((r) => r.key === 'quadriceps')!.id]).toBe(1);
  });
  it('are not selected by default, are selected only when chosen, and clear again', () => {
    expect([...regionSelectArray(null)].every((v) => v === 0)).toBe(true);
    const s = regionSelectArray('glutes');
    expect(s[glutes.id]).toBe(1); expect([...s].reduce((a, v) => a + v, 0)).toBe(1);
    expect(regionSelectArray('hamstrings')[glutes.id]).toBe(0);
    expect([...regionSelectArray(null)].every((v) => v === 0)).toBe(true);
  });
  it('are highlighted with the same amber as every other muscle', () => { expect(SELECT_COLOUR).toBe('#F5A623'); });
});

describe('selection', () => {
  it('lights every region of a muscle and nothing else', () => {
    const s = regionSelectArray('core');
    const lit = MUSCLE_REGIONS.filter((r) => s[r.id] === 1).map((r) => r.key).sort();
    expect(lit).toEqual(['abdominals', 'obliques']);
  });
  it('pulse strength stays between 0 and 1', () => {
    const p = regionPulseArray({ chest: 4, back: -2 });
    expect(p[1]).toBe(1); expect(p[2]).toBe(0);
  });
});

// The baked maps themselves: one check per figure, read from the files the app ships.
describe.each(FIGURES)('baked muscle map: %s figure', (fig) => {
  const report = JSON.parse(readFileSync(join(dir, `body-${fig}-muscle.json`), 'utf8')) as { muscleTexels: number; unlabelledMuscleTexels: number; regions: Record<string, number> };
  const red = redChannel(readFileSync(join(dir, `body-${fig}-muscle-ids.png`)));
  const counts = new Map<number, number>(); let invalid = 0;
  for (const v of red) {
    if (v % REGION_ID_STEP !== 0) { invalid++; continue; }
    counts.set(v / REGION_ID_STEP, (counts.get(v / REGION_ID_STEP) ?? 0) + 1);
  }
  it('has no muscle surface left without a region', () => { expect(report.unlabelledMuscleTexels).toBe(0); });
  it('stores only whole region numbers, each one known to the table', () => {
    expect(invalid).toBe(0);
    for (const id of counts.keys()) if (id !== 0) expect(muscleOfRegion(id), `region ${id}`).not.toBeNull();
  });
  it('contains every region of the table, with a real share of the surface', () => {
    const muscle = [...counts.entries()].filter(([id]) => id !== 0).reduce((a, [, n]) => a + n, 0);
    for (const r of MUSCLE_REGIONS) expect((counts.get(r.id) ?? 0) / muscle, `${fig} ${r.key}`).toBeGreaterThan(0.002);
  });
  it('has the glutes', () => { expect(counts.get(MUSCLE_REGIONS.find((r) => r.key === 'glutes')!.id) ?? 0).toBeGreaterThan(20000); });
  it('has an image for the painted shading', () => { expect(readFileSync(join(dir, `body-${fig}-muscle.webp`)).length).toBeGreaterThan(50000); });
});
