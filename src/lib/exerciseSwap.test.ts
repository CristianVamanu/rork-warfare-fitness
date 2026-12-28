import { describe, it, expect } from 'vitest';
import { swapOptions, movementPattern } from './exerciseSwap';

describe('exerciseSwap', () => {
  it('finds the movement pattern', () => {
    expect(movementPattern('Barbell Bench Press')).toBe('chest press');
    expect(movementPattern('Incline Dumbbell Press')).toBe('incline press');
    expect(movementPattern('Romanian Deadlift')).toBe('hinge');
    expect(movementPattern('Hammer Curl')).toBe('biceps');
    expect(movementPattern('Leg Curl')).toBe('hamstrings');
    expect(movementPattern('Lat Pulldown')).toBe('vertical pull');
  });

  it('offers same-movement swaps without the current lift', () => {
    const names = swapOptions({ name: 'Bench Press' }).map((o) => o.name);
    expect(names).toContain('Dumbbell Bench Press');
    expect(names).not.toContain('Bench Press');
  });

  it('adds library lifts on the same muscles, with their videos', () => {
    const lib = [
      { name: 'Barbell Bench Press', muscleGroups: ['Chest', 'Triceps'], videoUrl: 'a.mp4' },
      { name: 'Cable Fly', muscleGroups: ['Chest'], videoUrl: 'b.mp4' },
      { name: 'Leg Press', muscleGroups: ['Quads'], videoUrl: 'c.mp4' },
    ];
    const opts = swapOptions({ name: 'Bench Press' }, lib);
    expect(opts.find((o) => o.name === 'Cable Fly')?.videoUrl).toBe('b.mp4');
    expect(opts.find((o) => o.name === 'Leg Press')).toBeUndefined();
    expect(opts.find((o) => o.name === 'Barbell Bench Press')).toBeUndefined();
  });

  it('returns nothing for an unknown lift with no library match', () => {
    expect(swapOptions({ name: 'Turkish Get-Up' })).toEqual([]);
  });
});

describe('swap options stay in the same movement', () => {
  const lib = [
    { name: 'Walking Lunges', muscleGroups: ['Legs', 'Full Body'] },
    { name: 'Lat Pulldown', muscleGroups: ['Back', 'Lats'] },
    { name: 'Inverted Row', muscleGroups: ['Back'] },
  ];
  it('never offers lunges for pull-ups, even on a full-body day', () => {
    const names = swapOptions({ name: 'Pull-Ups', muscleGroup: 'Full Body' }, lib).map((o) => o.name);
    expect(names).not.toContain('Walking Lunges');
    expect(names).toContain('Lat Pulldown');
  });
  it('ignores muscle tags of a different movement pattern', () => {
    const names = swapOptions({ name: 'Pull-Ups', muscleGroup: 'Legs' }, lib).map((o) => o.name);
    expect(names).not.toContain('Walking Lunges');
  });
});

describe('patterns that used to be misread', () => {
  it('reads rear-delt work as rear delts, not chest', () => {
    expect(movementPattern('High Cable Rear Delt Flyes')).toBe('rear delts');
    expect(movementPattern('Reverse Pec Deck (Rear Delts)')).toBe('rear delts');
    expect(swapOptions({ name: 'Reverse Pec Deck (Rear Delts)' }).map((o) => o.name)).not.toContain('Dumbbell Fly');
  });
  it('does not find a row inside other words or on a cardio machine', () => {
    expect(movementPattern('Medicine Ball Throw')).toBeNull();
    expect(movementPattern('Narrow Push-Up')).toBe('chest press');
    expect(movementPattern('Timed Swim / Row Machine')).toBe('cardio');
    expect(movementPattern('Mid-Back Row Machine')).toBe('row');
    expect(movementPattern('Butterfly Stretch')).toBeNull();
  });
  it('covers lifts that had no swaps at all', () => {
    expect(movementPattern('Toe Press on Leg Press Machine')).toBe('calves');
    expect(movementPattern('Kettlebell Swing')).toBe('swing');
    expect(movementPattern('Chest Machine Press')).toBe('chest press');
    expect(movementPattern('JM Press')).toBe('triceps');
    expect(movementPattern("Farmer's Carry")).toBe('carry');
    expect(movementPattern('Russian Twist')).toBe('core');
    expect(swapOptions({ name: 'Easy Run' }).length).toBeGreaterThan(2);
  });
});

describe('equipment order', () => {
  it('lists what a bodyweight member can do first', () => {
    const names = swapOptions({ name: 'Push-Up' }, [], 8, 'minimal').map((o) => o.name);
    expect(names.slice(0, 2)).toEqual(['Incline Push-Up', 'Knee Push-Up']);
    expect(swapOptions({ name: 'Pull-Up' }, [], 8, 'minimal').map((o) => o.name).slice(0, 3)).toEqual(['Assisted Pull-Up', 'Chin-Up', 'Inverted Row']);
    expect(swapOptions({ name: 'Bodyweight Squat' }, [], 8, 'minimal')[0].name).toBe('Reverse Lunge');
  });
  it('lists dumbbell choices before machines for a home member, and keeps the rest', () => {
    const names = swapOptions({ name: 'Bench Press' }, [], 8, 'home').map((o) => o.name);
    expect(names.indexOf('Dumbbell Bench Press')).toBeLessThan(names.indexOf('Machine Chest Press'));
    expect(names).toContain('Machine Chest Press');
  });
  it('leaves the order alone for a gym member', () => {
    expect(swapOptions({ name: 'Bench Press' }, [], 8, 'full-gym')).toEqual(swapOptions({ name: 'Bench Press' }));
  });
});
