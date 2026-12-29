import { describe, it, expect } from 'vitest';
import { packDemo, timerSeconds, clock } from './challengeDemo';
import { CHALLENGE_PRESETS } from './challengePresets';

describe('the demo on a challenge pack', () => {
  it('shows the bodyweight exercise, not the barbell one with the same plain name', () => {
    expect(packDemo('Squats')?.id).toBe('bodyweight-squat');
    expect(packDemo('Lunges')?.id).toBe('forward-lunge');
  });
  it('reads past the numbers in a title', () => { expect(packDemo('100 Push-Ups a Day')?.id).toBe('push-up'); });
  it('has one for every exercise in the ready-made challenges, and none for a cold shower or steps', () => {
    const titles = [...new Set(CHALLENGE_PRESETS.flatMap((c) => c.tasks ?? []).map((t) => t.title))];
    expect(titles.filter((t) => !packDemo(t)).sort()).toEqual(['10,000 steps', 'Cold water']);
  });
});

describe('the timer on a challenge pack', () => {
  it('runs for packs counted in time only', () => {
    expect(timerSeconds({ unit: 'seconds' }, 45)).toBe(45); expect(timerSeconds({ unit: 'minutes' }, 2)).toBe(120);
    expect(timerSeconds({ unit: 'reps' }, 100)).toBeNull(); expect(timerSeconds({ unit: 'check' }, null)).toBeNull();
  });
  it('writes a time the way a stopwatch does', () => { expect([clock(9), clock(60), clock(125)]).toEqual(['9', '1:00', '2:05']); });
});
