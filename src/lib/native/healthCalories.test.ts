import { describe, it, expect, vi, beforeEach } from 'vitest';

// Stands in for the native health plugin. Mirrors the real one in the two
// ways that matter here: its daily summary refuses totalCalories, and every
// call is recorded so a test can see what was asked.
const calls: { fn: string; dataType: string }[] = [];
const today = () => new Date().toISOString();
vi.mock('@capgo/capacitor-health', () => ({
  Health: {
    queryAggregated: vi.fn(async ({ dataType }: { dataType: string }) => {
      calls.push({ fn: 'queryAggregated', dataType });
      if (dataType === 'totalCalories') throw new Error('Aggregated queries are not supported for totalCalories. Use readSamples instead.');
      if (dataType === 'calories') return { samples: [{ startDate: today(), value: 500 }] };
      if (dataType === 'steps') return { samples: [{ startDate: today(), value: 8000 }] };
      return { samples: [] };
    }),
    readSamples: vi.fn(async ({ dataType }: { dataType: string }) => {
      calls.push({ fn: 'readSamples', dataType });
      if (dataType === 'totalCalories') return { samples: [{ startDate: today(), value: 1200 }, { startDate: today(), value: 900 }] };
      return { samples: [] };
    }),
    queryWorkouts: vi.fn(async () => ({ workouts: [] })),
  },
}));

let platform: 'ios' | 'android' = 'ios';
vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => platform, isNativePlatform: () => true },
}));

async function read() {
  vi.resetModules();
  calls.length = 0;
  const mod = await import('./health');
  const days = await mod.readHealthDays(1);
  return { day: days[days.length - 1], diag: { ...mod.lastHealthDiag } };
}

describe('total calories read', () => {
  beforeEach(() => { platform = 'ios'; });

  it('iPhone: is not read at all, and active calories still come from the daily summary', async () => {
    const { day, diag } = await read();
    expect(calls.some((c) => c.dataType === 'totalCalories')).toBe(false);
    expect(day.totalKcal).toBeUndefined();
    expect(day.activeKcal).toBe(500);
    expect(day.steps).toBe(8000);
    expect(diag.totalCalories).toMatch(/not read on iPhone/);
    expect(diag.totalCalories).not.toMatch(/failed|error/);
  });

  it('Android: summed from its own records without asking for the unsupported summary', async () => {
    platform = 'android';
    const { day, diag } = await read();
    expect(calls.some((c) => c.fn === 'queryAggregated' && c.dataType === 'totalCalories')).toBe(false);
    expect(calls.some((c) => c.fn === 'readSamples' && c.dataType === 'totalCalories')).toBe(true);
    expect(day.totalKcal).toBe(2100);
    expect(day.activeKcal).toBe(500);
    expect(diag.totalCalories).toBe('2 records');
  });
});
