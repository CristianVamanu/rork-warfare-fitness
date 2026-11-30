import { describe, it, expect, beforeEach } from 'vitest';
import { readWeekCount, writeWeekCount, bumpWeekCount, mondayKey } from './weekCount';

const store: Record<string, string> = {};
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => (k in store ? store[k] : null), setItem: (k: string, v: string) => { store[k] = v; },
    removeItem: (k: string) => { delete store[k]; }, clear: () => {}, key: () => null, length: 0,
  } as Storage;
});

describe('weekCount', () => {
  it('is unknown until the server answered once', () => { expect(readWeekCount('u')).toBeNull(); });
  it('remembers the server count and adds a just-saved workout', () => {
    writeWeekCount('u', 1); bumpWeekCount('u'); expect(readWeekCount('u')).toBe(2);
  });
  it('does not invent a count it never had', () => { bumpWeekCount('u'); expect(readWeekCount('u')).toBeNull(); });
  it('is per account', () => { writeWeekCount('a', 3); expect(readWeekCount('b')).toBeNull(); });
  it('weeks start on Monday', () => {
    expect(mondayKey(new Date(2026, 10, 30))).toBe('2026-11-24'); // Sun 30 Nov -> Mon 24 Nov
    expect(mondayKey(new Date(2026, 11, 1))).toBe('2026-11-30');  // Tue 1 Dec -> Mon 30 Nov
  });
});
