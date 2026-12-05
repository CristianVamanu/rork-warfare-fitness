import { describe, it, expect } from 'vitest';
import { welcomeStateFor, setWelcomeState, welcomeState, onWelcomeState } from './welcomeGate';

const base = { signedIn: true, hasProfile: true, staff: false, seen: false, dismissed: false, settings: 'loaded' as const, hasVideo: true, entitled: true };

describe('welcomeStateFor', () => {
  it('is checking until the profile and settings are in', () => {
    expect(welcomeStateFor({ ...base, hasProfile: false })).toBe('checking');
    expect(welcomeStateFor({ ...base, signedIn: false })).toBe('checking');
    expect(welcomeStateFor({ ...base, settings: 'loading' })).toBe('checking');
  });
  it('holds the tour while an unseen video is open or still to come', () => {
    expect(welcomeStateFor(base)).toBe('open');
    // Just paid: the membership has not arrived yet.
    expect(welcomeStateFor({ ...base, entitled: false })).toBe('waiting');
  });
  it('is clear once seen, dismissed, for staff, or with no video', () => {
    expect(welcomeStateFor({ ...base, seen: true })).toBe('clear');
    expect(welcomeStateFor({ ...base, dismissed: true })).toBe('clear');
    expect(welcomeStateFor({ ...base, staff: true })).toBe('clear');
    expect(welcomeStateFor({ ...base, hasVideo: false })).toBe('clear');
    expect(welcomeStateFor({ ...base, settings: 'failed' })).toBe('clear');
  });
  it('a seen account is clear even while settings load', () => {
    expect(welcomeStateFor({ ...base, seen: true, settings: 'loading' })).toBe('clear');
  });
});

describe('welcome state store', () => {
  it('tells listeners only on a change', () => {
    let n = 0; const off = onWelcomeState(() => { n++; });
    setWelcomeState('open'); setWelcomeState('open'); setWelcomeState('clear');
    off(); setWelcomeState('checking');
    expect(n).toBe(2);
    expect(welcomeState()).toBe('checking');
  });
});
