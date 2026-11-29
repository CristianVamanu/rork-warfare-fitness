import { describe, it, expect } from 'vitest';
import { pickDemoClip } from './demoClip';

const lib = (...names: string[]) => names.map((name) => ({ name, videoUrl: `u/${name}` }));
const pick = (id: string, ...names: string[]) => pickDemoClip(id, [], lib(...names))?.name ?? null;

describe('demo clip for a ranked lift', () => {
  it('uses a known clip name when the library has it', () => {
    expect(pick('row', 'Dumbbell Bent-over Row', 'Barbell Bent-over Row Overgrip', 'Barbell Underhand Bent-over Row')).toBe('Barbell Bent-over Row Overgrip');
    expect(pick('chinup', 'Chin-ups (narrow parallel grip)', 'Close Grip Chin-up')).toBe('Close Grip Chin-up');
  });
  it('finds the lift under an unfamiliar name', () => {
    expect(pick('row', 'Cable Seated Row', 'Barbell Bent Over Row (overhand)', 'Dumbbell Bent-over Row')).toBe('Barbell Bent Over Row (overhand)');
    expect(pick('deadlift', 'Dumbbell Deadlift', 'Barbell Straight Leg Deadlift', 'Barbell Conventional Deadlift')).toBe('Barbell Conventional Deadlift');
    expect(pick('pushup', 'Incline Push-Ups', 'Wide Grip Push-ups', 'Standard Push-ups')).toBe('Standard Push-ups');
  });
  it('shows nothing before it shows a different exercise', () => {
    expect(pick('chinup', 'Chin-ups (narrow parallel grip)', 'Stretching - Chin-to-chest Stretch')).toBeNull();
    expect(pick('row', 'Barbell Upright Row (wide-grip)', 'Dumbbell Bent-over Row', 'Lever T-bar Row', 'Band Bent-over Row')).toBeNull();
    expect(pick('deadlift', 'Kettlebell Deadlift', 'Dumbbell Stiff Leg Deadlift')).toBeNull();
    expect(pick('dip', 'Bench Dips', 'Lever Seated Dips', 'Scapula Dips')).toBeNull();
    expect(pick('squat', 'Sled Hack Squat', 'Dumbbell Goblet Squat')).toBeNull();
  });
  it('accepts an alias', () => expect(pickDemoClip('bench', [], [{ name: 'Chest Press Classic', aliases: ['Barbell Bench Press'], videoUrl: 'x' }])?.name).toBe('Chest Press Classic'));
});
