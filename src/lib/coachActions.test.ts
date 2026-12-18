import { describe, it, expect } from 'vitest';
import { mayCoach, coachIdFor, approvedByReview, cleanNutrition, cleanGoal, cleanMessage, enrolUpdates } from './coachActions';

describe('mayCoach', () => {
  it('lets a trainer act only for their own clients, and the admin for any member', () => {
    expect(mayCoach('trainer', 't1', { trainerId: 't1' })).toBe(true);
    expect(mayCoach('trainer', 't1', { trainerId: 't2' })).toBe(false);
    expect(mayCoach('admin', 'a', { trainerId: 't2' })).toBe(true);
    expect(mayCoach('user', 'u', { trainerId: 'u' })).toBe(false);
  });
  it('never treats staff or a missing account as a client', () => {
    expect(mayCoach('admin', 'a', { role: 'trainer' })).toBe(false);
    expect(mayCoach('admin', 'a', null)).toBe(false);
  });
});

describe('coachIdFor', () => {
  it('is the assigned trainer while that account is staff, else the owner', () => {
    expect(coachIdFor({ trainerId: 't1' }, 'trainer', 'owner')).toBe('t1');
    expect(coachIdFor({ trainerId: 't1' }, 'user', 'owner')).toBe('owner');
    expect(coachIdFor({}, undefined, 'owner')).toBe('owner');
    expect(coachIdFor({}, undefined, null)).toBeNull();
  });
});

describe('approvedByReview', () => {
  it('needs a change after creation', () => {
    expect(approvedByReview('approved', 1000, 5000)).toBe(true);
    expect(approvedByReview('approved', 1000, 1000)).toBe(false);
    expect(approvedByReview('pending', 1000, 5000)).toBe(false);
    expect(approvedByReview('approved', null, 5000)).toBe(false);
  });
});

describe('cleaners', () => {
  it('nutrition: accepts sensible numbers, rounds, rejects the rest', () => {
    expect(cleanNutrition({ calories: '2200', protein: 160.4, carbs: 220, fat: 70, coachNotes: ' eat ' })).toEqual({ calories: 2200, protein: 160, carbs: 220, fat: 70, coachNotes: 'eat' });
    expect(cleanNutrition({ calories: 200, protein: 1, carbs: 1, fat: 1 })).toMatch(/Calories/);
    expect(cleanNutrition({ calories: 2000, protein: -5, carbs: 1, fat: 1 })).toMatch(/grams/);
  });
  it('goal: needs a title, defaults the category, checks the target', () => {
    expect(cleanGoal({ title: 'Squat 100 kg', targetValue: '100', unit: 'kg', targetDate: '2027-03-01' })).toEqual({ title: 'Squat 100 kg', category: 'custom', targetValue: 100, unit: 'kg', targetDate: '2027-03-01' });
    expect(cleanGoal({ title: 'x' })).toMatch(/title/);
    expect(cleanGoal({ title: 'Lose fat', targetValue: -3 })).toMatch(/positive/);
    expect(cleanGoal({ title: 'Lose fat', category: 'weight', targetDate: 'soon' })).toEqual({ title: 'Lose fat', category: 'weight' });
  });
  it('message: trimmed, non-empty, at most 2,000 characters', () => {
    expect(cleanMessage('  hi ')).toBe('hi');
    expect(cleanMessage('   ')).toBeNull();
    expect(cleanMessage('x'.repeat(2001))).toBeNull();
    expect(cleanMessage(5)).toBeNull();
  });
});

describe('enrolUpdates', () => {
  const NOW = 'NOW', DEL = 'DEL';
  it('starts a new program fresh and keeps the place in the one being left', () => {
    const u = enrolUpdates({ programId: 'old', programName: 'Old', completedWorkouts: 7, totalWorkouts: 36, lastCompletedDayIndex: 2 }, {}, { id: 'new', name: 'New' }, 48, NOW, DEL, 'ISO');
    expect(u['programProgress.old']).toEqual({ programName: 'Old', enrolledAt: NOW, completedWorkouts: 7, totalWorkouts: 36, lastCompletedDayIndex: 2 });
    expect(u['activeProgram.programId']).toBe('new');
    expect(u['activeProgram.completedWorkouts']).toBe(0);
    expect(u['activeProgram.totalWorkouts']).toBe(48);
    expect(u['activeProgram.lastCompletedDayIndex']).toBe(DEL);
    expect(u['activeProgram.programStartDate']).toBe('ISO');
  });
  it('resumes a program the member was on before and clears its saved copy', () => {
    const u = enrolUpdates({ programId: 'old' }, { back: { programName: 'Back', completedWorkouts: 12, lastCompletedDayIndex: 4, programStartDate: 'then', keepGoing: true } }, { id: 'back', name: 'Back' }, 40, NOW, DEL, 'ISO');
    expect(u['activeProgram.completedWorkouts']).toBe(12);
    expect(u['activeProgram.lastCompletedDayIndex']).toBe(4);
    expect(u['activeProgram.programStartDate']).toBe('then');
    expect(u['activeProgram.keepGoing']).toBe(true);
    expect(u['programProgress.back']).toBe(DEL);
  });
  it('assigning the program the member is already on saves nothing extra', () => {
    const u = enrolUpdates({ programId: 'same', completedWorkouts: 3 }, {}, { id: 'same', name: 'Same' }, 20, NOW, DEL, 'ISO');
    expect(Object.keys(u).some((k) => k.startsWith('programProgress.'))).toBe(false);
  });
});
