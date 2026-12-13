import { describe, it, expect, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { inferEquipment } from './programMarketing';

describe('inferEquipment', () => {
  it('does not list a barbell for dumbbell versions of barbell lifts', () => {
    expect(inferEquipment(['Dumbbell Overhead Press', 'Dumbbell Bench Press', 'Dumbbell Romanian Deadlift', 'Goblet Squat'])).toEqual(['Dumbbells']);
  });
  it('assumes a barbell for a bare lift name', () => {
    expect(inferEquipment(['Bench Press', 'Deadlift'])).toEqual(['Barbell and plates']);
    expect(inferEquipment(['Barbell Row'])).toEqual(['Barbell and plates']);
  });
  it('does not list a kettlebell for a dumbbell swing, but does for a bare swing', () => {
    expect(inferEquipment(['Dumbbell Swing'])).toEqual(['Dumbbells']);
    expect(inferEquipment(['Kettlebell Swing'])).toEqual(['Kettlebell']);
  });
  it('does not read "Crunch" as running', () => {
    expect(inferEquipment(['Crunch', 'Reverse Crunches', 'Push-Up'])).toEqual([]);
    expect(inferEquipment(['1.5-Mile Timed Run'])).toEqual(['Somewhere to run or ruck']);
  });
  it('handles the built-in Burn Ops list', () => {
    expect(inferEquipment(['1.5-Mile Timed Run', 'Assisted Pull-Up', 'Bodyweight Squat', 'Dumbbell Goblet Squat', 'Dumbbell Row', 'Dumbbell Shoulder Press', 'Jumping Jack', 'Plank', 'Push-Up', 'Sit-Up', 'Walking Lunge']))
      .toEqual(['Dumbbells', 'Pull-up bar', 'Somewhere to run or ruck']);
  });
});
