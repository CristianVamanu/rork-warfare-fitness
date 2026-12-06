import { describe, it, expect } from 'vitest';
import { watchNotice, recentWatchData, dayHasWatchData } from './watchNotice';

const base = { busy: false, todayEmpty: false, noSource: false, failed: false, recentData: false };

describe('watchNotice', () => {
  it('does not ask for access when today is empty but recent days arrived', () => {
    expect(watchNotice({ ...base, todayEmpty: true, recentData: true })).toBe('none');
  });
  it('asks when today is empty and nothing arrived recently either', () => {
    expect(watchNotice({ ...base, todayEmpty: true })).toBe('empty');
  });
  it('still reports a failed read, with or without data today', () => {
    expect(watchNotice({ ...base, failed: true, recentData: true })).toBe('partial');
    expect(watchNotice({ ...base, failed: true, todayEmpty: true, recentData: true })).toBe('empty');
  });
  it('still reports that no app is writing into the health store', () => {
    expect(watchNotice({ ...base, noSource: true, recentData: true })).toBe('empty');
  });
  it('shows nothing while syncing or when all is well', () => {
    expect(watchNotice({ ...base, busy: true, todayEmpty: true })).toBe('none');
    expect(watchNotice(base)).toBe('none');
  });
});

describe('recentWatchData', () => {
  it('counts a day with any reading and ignores blank days', () => {
    expect(dayHasWatchData({ steps: null, sleepMinutes: null })).toBe(false);
    expect(dayHasWatchData(undefined)).toBe(false);
    expect(dayHasWatchData({ restingHeartRate: 53 })).toBe(true);
    expect(recentWatchData([undefined, { steps: null }, { activeKcal: 410 }])).toBe(true);
    expect(recentWatchData([undefined, null, {}])).toBe(false);
  });
});
