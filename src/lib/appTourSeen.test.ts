import { describe, it, expect } from 'vitest';
import { tourAlreadySeen, TOUR_ACCOUNT_SINCE } from './appTourSeen';

const before = new Date(TOUR_ACCOUNT_SINCE - 86_400_000), after = new Date(TOUR_ACCOUNT_SINCE + 60_000);

describe('tourAlreadySeen', () => {
  it('an account that has it on record has seen it, on any device', () => {
    expect(tourAlreadySeen({ accountSeen: true, deviceDone: false, createdAt: after })).toBe(true);
  });
  it('a new account is shown the tour even on a device where someone finished it before', () => {
    expect(tourAlreadySeen({ accountSeen: false, deviceDone: true, createdAt: after })).toBe(false);
    expect(tourAlreadySeen({ accountSeen: false, deviceDone: true, createdAt: { toDate: () => after } })).toBe(false);
  });
  it('an older account keeps the answer its device remembers', () => {
    expect(tourAlreadySeen({ accountSeen: false, deviceDone: true, createdAt: before })).toBe(true);
    expect(tourAlreadySeen({ accountSeen: false, deviceDone: true, createdAt: before.toISOString() })).toBe(true);
    expect(tourAlreadySeen({ accountSeen: false, deviceDone: false, createdAt: before })).toBe(false);
  });
  it('with no readable creation date the device flag is trusted', () => {
    expect(tourAlreadySeen({ accountSeen: false, deviceDone: true, createdAt: undefined })).toBe(true);
    expect(tourAlreadySeen({ accountSeen: false, deviceDone: true, createdAt: 'nonsense' })).toBe(true);
  });
});
