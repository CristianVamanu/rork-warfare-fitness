import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { MUSCLES } from './muscleRecovery';
import { MUSCLE_REGIONS, REGION_ID_STEP, SELECT_COLOUR, muscleOfRegion, regionsOfMuscle } from './muscleMap';

/** The red channel of an 8-bit grey, RGB or RGBA PNG, decoded here so the test needs no image library. */
function redChannel(file: Buffer): Uint8Array {
  let o = 8, width = 0, height = 0, channels = 3; const idat: Buffer[] = [];
  while (o < file.length) {
    const len = file.readUInt32BE(o), type = file.toString('ascii', o + 4, o + 8), data = file.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); if (data[8] !== 8 || data[12] !== 0) throw new Error('unsupported PNG'); channels = data[9] === 6 ? 4 : data[9] === 2 ? 3 : data[9] === 0 ? 1 : (() => { throw new Error('unsupported PNG colour type'); })(); }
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
  it('gives every region a unique number that fits the map image', () => {
    const ids = MUSCLE_REGIONS.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) { expect(id).toBeGreaterThan(0); expect(id * REGION_ID_STEP).toBeLessThanOrEqual(255); }
  });
  it('covers every tracked muscle, so none is left without a place on the body', () => {
    for (const m of MUSCLES) expect(regionsOfMuscle(m).length, m).toBeGreaterThan(0);
  });
  it('maps a region number back to its muscle, and 0 or an unknown number to nothing', () => {
    expect(muscleOfRegion(1)).toBe('chest'); expect(muscleOfRegion(2)).toBe('back'); expect(muscleOfRegion(13)).toBe('core');
    expect(muscleOfRegion(0)).toBeNull(); expect(muscleOfRegion(15)).toBeNull();
  });
});

describe('selection', () => {
  it('counts the abdominals and obliques together as the core', () => { expect(regionsOfMuscle('core').map((r) => r.key).sort()).toEqual(['abdominals', 'obliques']); });
  it('is the same brand amber for every muscle', () => { expect(SELECT_COLOUR).toBe('#F5A623'); });
});

// The muscle maps the app ships, one per picture.
const VIEWS = ['front', 'side', 'back'] as const;
const countsOf = (fig: string, view: string) => { const c = new Map<number, number>(); for (const v of redChannel(readFileSync(join(dir, `figure-${fig}-${view}-muscles.png`)))) c.set(v / REGION_ID_STEP, (c.get(v / REGION_ID_STEP) ?? 0) + 1); return c; };
/** Where the component turns the figure for each muscle. */
const FROM_BACK = ['back', 'traps', 'triceps', 'glutes', 'hamstrings', 'calves'];

describe.each(FIGURES)('muscle maps: %s figure', (fig) => {
  it.each(VIEWS)('%s: only whole region numbers known to the table, and a picture to go with it', (view) => {
    for (const id of countsOf(fig, view).keys()) if (id !== 0) expect(muscleOfRegion(id), `region ${id}`).not.toBeNull();
    expect(readFileSync(join(dir, `figure-${fig}-${view}.webp`)).length).toBeGreaterThan(50000);
  });
  it('shows every muscle, at a size a finger can hit, in the view it is turned to', () => {
    const front = countsOf(fig, 'front'), back = countsOf(fig, 'back');
    for (const m of MUSCLES) expect(regionsOfMuscle(m).reduce((n, r) => n + ((FROM_BACK.includes(m) ? back : front).get(r.id) ?? 0), 0), m).toBeGreaterThan(1500);
  });
});
