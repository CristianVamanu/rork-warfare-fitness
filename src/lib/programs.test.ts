import { describe, it, expect } from 'vitest';
import { getNextSession, getLastTrainingSlotIndex, countTrainingSlotsThrough, getTotalTrainingDays, getProgramDayProgress, pickBestProgram, MOCK_PROGRAMS } from './programs';
import type { Program, ProgramDay } from '@/types';

const train = (label: string): ProgramDay => ({ label, isRest: false, exercises: [{ id: 'e', name: 'Squat', sets: 3, reps: 10, restSeconds: 60 }] });
const rest = (): ProgramDay => ({ label: 'Rest', isRest: true, exercises: [] });

// train, train, REST, train, REST, train, REST — same shape as most seed programs
const prog = (schedule: ProgramDay[], weeks = 4): Program => ({
  id: 't', name: 'T', description: '', level: 'beginner', goal: 'general',
  weeks, daysPerWeek: schedule.filter((d) => !d.isRest).length,
  exercises: [], schedule, createdBy: 'test', isPublic: true,
});
const standard = prog([train('A'), train('B'), rest(), train('C'), rest(), train('D'), rest()]);

const todayStr = () => new Date().toLocaleDateString('sv-SE');
const yesterdayStr = () => new Date(Date.now() - 86_400_000).toLocaleDateString('sv-SE');
const daysAgoStr = (n: number) => new Date(Date.now() - n * 86_400_000).toLocaleDateString('sv-SE');

describe('getNextSession — rest days are shown, then explicitly skipped', () => {
  it('returns the next training slot directly when it is not a rest day', () => {
    const s = getNextSession(standard, -1, undefined);
    expect(s).toMatchObject({ index: 0, isRestToday: false });
    expect(s!.nextTraining).toMatchObject({ index: 0 });
  });

  it('shows the rest day on the day it is due, and the day after the workout', () => {
    // Trained today → the rest day is still ahead. Trained yesterday → today
    // IS the rest day. Never trained → nothing has expired.
    for (const when of [todayStr(), yesterdayStr(), undefined]) {
      const s = getNextSession(standard, 1, when);
      expect(s, `lastWorkoutDate=${when}`).toMatchObject({ index: 2, isRestToday: true });
      expect(s!.day.isRest).toBe(true);
      expect(s!.nextTraining).toMatchObject({ index: 3 });
    }
  });

  it('is a pure function of the `today` it is given — the page re-renders with a new date, not a new clock read', () => {
    // Trained on the 14th, rest slot next. Rendered on the 15th the rest day
    // stands; the same props on the 16th must yield the training slot. This
    // is what useLocalDate() feeds in when the calendar rolls over under an
    // app that was left open.
    expect(getNextSession(standard, 1, '2026-09-14', '2026-09-15')).toMatchObject({ index: 2, isRestToday: true });
    expect(getNextSession(standard, 1, '2026-09-14', '2026-09-16')).toMatchObject({ index: 3, isRestToday: false });
    // Two rest slots in a row take two days.
    const twoRests = prog([train('A'), rest(), rest(), train('B'), rest(), rest(), rest()]);
    expect(getNextSession(twoRests, 0, '2026-09-14', '2026-09-16')).toMatchObject({ index: 2, isRestToday: true });
    expect(getNextSession(twoRests, 0, '2026-09-14', '2026-09-17')).toMatchObject({ index: 3, isRestToday: false });
    // A garbage `today` degrades to "nothing expired", never to a crash.
    expect(getNextSession(standard, 1, '2026-09-14', 'not-a-date')).toMatchObject({ index: 2, isRestToday: true });
  });

  it('a rest day expires at local midnight — the reported bug', () => {
    // Trained two days ago with one rest slot next: yesterday was the rest
    // day, so today the workout is waiting. This is the case that used to
    // show "Rest day" forever until Skip was pressed.
    const s = getNextSession(standard, 1, daysAgoStr(2));
    expect(s).toMatchObject({ index: 3, isRestToday: false });
  });

  it('a long absence still lands on the next workout, never past it', () => {
    // Away a fortnight. The single rest slot is spent; slot 3 is training
    // and stays put however much budget is left over.
    const s = getNextSession(standard, 1, daysAgoStr(14));
    expect(s).toMatchObject({ index: 3, isRestToday: false });
    expect(s!.day.isRest).toBe(false);
  });

  it('consecutive rest slots expire one per day, not all at once', () => {
    const p = prog([train('A'), rest(), rest(), train('B'), rest(), rest(), rest()]);
    expect(getNextSession(p, 0, todayStr())).toMatchObject({ index: 1, isRestToday: true });
    expect(getNextSession(p, 0, yesterdayStr())).toMatchObject({ index: 1, isRestToday: true });
    expect(getNextSession(p, 0, daysAgoStr(2))).toMatchObject({ index: 2, isRestToday: true });
    expect(getNextSession(p, 0, daysAgoStr(3))).toMatchObject({ index: 3, isRestToday: false });
  });

  it('an all-rest schedule cannot run away however long the absence', () => {
    const allRest = prog([rest(), rest(), rest(), rest(), rest(), rest(), rest()]);
    const s = getNextSession(allRest, 0, daysAgoStr(400));
    expect(s!.isRestToday).toBe(true);
    expect(s!.nextTraining).toBeNull();
  });

  it('after skipping the rest day (pointer on the rest slot) the next workout is offered', () => {
    const s = getNextSession(standard, 2, todayStr()); // pointer now ON the rest slot
    expect(s).toMatchObject({ index: 3, isRestToday: false });
  });

  it('consecutive rest slots are shown one at a time; nextTraining points past all of them', () => {
    const p = prog([train('A'), rest(), rest(), rest(), train('B'), rest(), rest()]);
    expect(getNextSession(p, 0)).toMatchObject({ index: 1, isRestToday: true, nextTraining: { index: 4 } });
    expect(getNextSession(p, 1)).toMatchObject({ index: 2, isRestToday: true, nextTraining: { index: 4 } });
    expect(getNextSession(p, 3)).toMatchObject({ index: 4, isRestToday: false });
  });

  it('alternating program: workout → rest shown → skip → workout, never stuck', () => {
    const alt = prog([train('A'), rest(), train('B'), rest(), train('C'), rest(), rest()]);
    expect(getNextSession(alt, 0)).toMatchObject({ index: 1, isRestToday: true });   // after A: rest shown
    expect(getNextSession(alt, 1)).toMatchObject({ index: 2, isRestToday: false });  // skipped: B offered
    expect(getNextSession(alt, 2)).toMatchObject({ index: 3, isRestToday: true });   // after B: rest shown
    expect(getNextSession(alt, 6)).toMatchObject({ index: 7, isRestToday: false });  // week wraps to A
  });

  it('all-rest schedule shows rest with no next training', () => {
    const allRest = prog([rest(), rest(), rest(), rest(), rest(), rest(), rest()]);
    const s = getNextSession(allRest, 0);
    expect(s!.isRestToday).toBe(true);
    expect(s!.nextTraining).toBeNull();
  });

  it('every seed program: from any slot there is always a nextTraining', () => {
    for (const p of MOCK_PROGRAMS) {
      for (let last = -1; last < 14; last++) {
        const s = getNextSession(p, last);
        expect(s, `${p.id} slot ${last}`).not.toBeNull();
        expect(s!.nextTraining, `${p.id} no training after slot ${last}`).not.toBeNull();
      }
    }
  });
});

describe('getLastTrainingSlotIndex — what "Repeat today" should open', () => {
  it('returns the slot itself when it is a training day', () => {
    expect(getLastTrainingSlotIndex(standard, 1)).toBe(1);
  });
  it('walks back past a skipped rest slot to the last real session', () => {
    expect(getLastTrainingSlotIndex(standard, 2)).toBe(1); // slot 2 is Rest
    expect(getLastTrainingSlotIndex(standard, 4)).toBe(3); // slot 4 is Rest
  });
  it('is null before anything has been trained', () => {
    expect(getLastTrainingSlotIndex(standard, -1)).toBeNull();
  });
});

describe('progress units — training days, not schedule slots', () => {
  it('countTrainingSlotsThrough excludes rest slots', () => {
    // slots 0..6 = A,B,rest,C,rest,D,rest → 4 training days in week 1
    expect(countTrainingSlotsThrough(standard, 6)).toBe(4);
    expect(countTrainingSlotsThrough(standard, 1)).toBe(2);
    expect(countTrainingSlotsThrough(standard, 2)).toBe(2); // rest slot adds nothing
    expect(countTrainingSlotsThrough(standard, -1)).toBe(0);
  });

  it('getTotalTrainingDays matches weeks × training-days-per-week for unphased programs', () => {
    expect(getTotalTrainingDays(standard)).toBe(4 * 4);
  });

  it('getTotalTrainingDays is phase-aware', () => {
    const phased: Program = {
      ...standard,
      weeks: 4,
      phases: [
        { id: 'p1', label: 'P1', startWeek: 1, endWeek: 2, schedule: standard.schedule! }, // 4 days/wk
        { id: 'p2', label: 'P2', startWeek: 3, endWeek: 4, schedule: [train('A'), train('B'), train('C'), train('D'), train('E'), rest(), rest()] }, // 5 days/wk
      ],
    };
    expect(getTotalTrainingDays(phased)).toBe(2 * 4 + 2 * 5);
  });

  it('every non-phased seed program totals weeks × daysPerWeek exactly', () => {
    // Phased programs (e.g. p15) deliberately vary training days per phase —
    // that's the whole point of getTotalTrainingDays being phase-aware (see
    // the test above) — so the top-level daysPerWeek × weeks equality only
    // holds for programs using one flat schedule throughout.
    for (const p of MOCK_PROGRAMS) {
      if (p.phases?.length) continue;
      expect(getTotalTrainingDays(p), p.id).toBe(p.weeks * p.daysPerWeek);
    }
  });
});

describe('pickBestProgram — weight-goal timeline scoring', () => {
  const goalMatch = (weeks: number, id: string): Program => ({
    ...standard, id, weeks, goal: 'weight-loss',
  });
  const pool: Program[] = [goalMatch(8, 'short'), goalMatch(24, 'medium'), goalMatch(52, 'long')];

  it('without a weeks-to-goal hint, ties are broken by goal/level/days only (first equally-good match wins)', () => {
    const result = pickBestProgram(pool, 'lose-fat', 'beginner', 4);
    expect(result!.id).toBe('short'); // all score equally on goal/level/days — first one wins the sort
  });

  it('prefers the program whose duration is closest to the estimated timeline', () => {
    const result = pickBestProgram(pool, 'lose-fat', 'beginner', 4, undefined, undefined, 24);
    expect(result!.id).toBe('medium');
  });

  it('a far-off duration match is never enough to beat a real goal-category mismatch', () => {
    // "wrong-goal" matches the 24-week timeline exactly but has the wrong
    // goal category — the 10-point goal-match bonus plus level match should
    // still make a same-goal program a better pick even at a worse duration.
    const wrongGoal: Program = { ...standard, id: 'wrong-goal', weeks: 24, goal: 'strength' };
    const rightGoalOffDuration: Program = { ...standard, id: 'right-goal', weeks: 8, goal: 'weight-loss' };
    const result = pickBestProgram([wrongGoal, rightGoalOffDuration], 'lose-fat', 'beginner', 4, undefined, undefined, 24);
    expect(result!.id).toBe('right-goal');
  });
});

describe('pickBestProgram — a program written for the other sex is not a candidate', () => {
  // The live catalogue, reduced to the three programs that decide this case:
  // the only beginner hypertrophy program is the women's one.
  const valkyrie: Program = { ...standard, id: 'valkyrie', goal: 'hypertrophy', level: 'beginner', daysPerWeek: 4, targetGender: 'female' };
  const alphaBulk: Program = { ...standard, id: 'alpha-bulk', goal: 'hypertrophy', level: 'intermediate', daysPerWeek: 3 };
  const homeFront: Program = { ...standard, id: 'home-front', goal: 'general', level: 'beginner', daysPerWeek: 4 };
  const pool = [valkyrie, alphaBulk, homeFront];

  it('never hands a man the women\'s program, even when it is the closest fit on paper', () => {
    // Before: Valkyrie scored 10 (goal) + 6 (level) - 3 (sex) = 13 and won.
    const result = pickBestProgram(pool, 'build-muscle', 'beginner', 4, 'male');
    expect(result!.id).not.toBe('valkyrie');
  });

  it('still gives it to a woman', () => {
    expect(pickBestProgram(pool, 'build-muscle', 'beginner', 4, 'female')!.id).toBe('valkyrie');
  });

  it('with no sex given, nothing is excluded', () => {
    expect(pickBestProgram(pool, 'build-muscle', 'beginner', 4)!.id).toBe('valkyrie');
  });

  it('falls back to it only when it is the only program there is', () => {
    expect(pickBestProgram([valkyrie], 'build-muscle', 'beginner', 4, 'male')!.id).toBe('valkyrie');
  });
});

describe('pickBestProgram — the selection programs are reachable', () => {
  const sas: Program = { ...standard, id: 'sas', goal: 'endurance', level: 'intermediate', daysPerWeek: 5 };
  const legion: Program = { ...standard, id: 'legion', goal: 'endurance', level: 'advanced', daysPerWeek: 6 };
  const burnOps: Program = { ...standard, id: 'burn-ops', goal: 'weight-loss', level: 'beginner', daysPerWeek: 6 };
  const forge: Program = { ...standard, id: 'forge', goal: 'strength', level: 'intermediate', daysPerWeek: 3 };
  const homeFront: Program = { ...standard, id: 'home-front', goal: 'general', level: 'beginner', daysPerWeek: 4 };
  const pool = [sas, legion, burnOps, forge, homeFront];

  it('"military-prep" routes to an endurance program, not the general fallback', () => {
    // Before the goal existed, endurance programs were assigned in 0 of 96
    // simulated onboarding combinations.
    expect(pickBestProgram(pool, 'military-prep', 'intermediate', 5)!.id).toBe('sas');
    expect(pickBestProgram(pool, 'military-prep', 'advanced', 6)!.id).toBe('legion');
  });

  it('a beginner asking for military prep still gets a selection program, at the nearest level', () => {
    expect(pickBestProgram(pool, 'military-prep', 'beginner', 4)!.goal).toBe('endurance');
  });
});

describe('pickBestProgram — days per week is a preference, not a fit', () => {
  const burnOps: Program = { ...standard, id: 'burn-ops', goal: 'weight-loss', level: 'beginner', daysPerWeek: 6 };
  const forge: Program = { ...standard, id: 'forge', goal: 'strength', level: 'intermediate', daysPerWeek: 3 };
  const homeFront: Program = { ...standard, id: 'home-front', goal: 'general', level: 'beginner', daysPerWeek: 3 };

  it('a 3-day fat-loss beginner gets the fat-loss program, even though it is written for 6 days', () => {
    // Programs advance session by session, so the 6-day program simply takes
    // longer at 3 a week. At the old -2/day penalty this person was sent to
    // a strength program instead.
    expect(pickBestProgram([burnOps, forge, homeFront], 'lose-fat', 'beginner', 3)!.id).toBe('burn-ops');
  });

  it('days still break ties between programs that match on goal and level', () => {
    const six: Program = { ...standard, id: 'six', goal: 'weight-loss', level: 'beginner', daysPerWeek: 6 };
    const three: Program = { ...standard, id: 'three', goal: 'weight-loss', level: 'beginner', daysPerWeek: 3 };
    expect(pickBestProgram([six, three], 'lose-fat', 'beginner', 3)!.id).toBe('three');
    expect(pickBestProgram([six, three], 'lose-fat', 'beginner', 6)!.id).toBe('six');
  });
});

describe('getProgramDayProgress — progress counted in days, rest days included', () => {
  const enrollment = { completedWorkouts: 3, totalWorkouts: 16 }; // `standard`: 4 weeks × 4 sessions
  it('a 4-week, 7-slot program is 28 days; slots behind the next one are done', () => {
    // Next slot is index 4 → four days behind it (incl. two rest slots).
    expect(getProgramDayProgress(standard, enrollment, 4)).toMatchObject({ dayNumber: 5, daysDone: 4, totalDays: 28, pct: 14, finished: false });
  });
  it('a served rest day moves the number, a training day does not have to happen', () => {
    const a = getProgramDayProgress(standard, enrollment, 2);
    const b = getProgramDayProgress(standard, enrollment, 3); // rest slot 2 passed
    expect(b.daysDone).toBe(a.daysDone + 1);
  });
  it('finishes on the last day, or when every session is done — whichever comes first', () => {
    expect(getProgramDayProgress(standard, enrollment, 28)).toMatchObject({ daysDone: 28, dayNumber: 28, pct: 100, finished: true });
    expect(getProgramDayProgress(standard, { completedWorkouts: 16, totalWorkouts: 16 }, 26)).toMatchObject({ finished: true, pct: 100 });
  });
  it('falls back to session counts when the program has not resolved', () => {
    expect(getProgramDayProgress(null, { completedWorkouts: 3, totalWorkouts: 39 }, 99)).toMatchObject({ dayNumber: 4, daysDone: 3, totalDays: 39, pct: 8 });
  });
  it('never divides by zero on a legacy enrollment with no totals', () => {
    expect(getProgramDayProgress(null, { completedWorkouts: 0, totalWorkouts: 0 }, 0)).toMatchObject({ pct: 0, totalDays: 0, finished: false });
  });
});

describe('keep going — a finished program the member chose to carry on with', () => {
  it('is never finished again and counts weeks on, without touching anyone else', () => {
    const keep = { completedWorkouts: 16, totalWorkouts: 16, keepGoing: true };
    for (const slot of [28, 29, 35, 400]) {
      expect(getProgramDayProgress(standard, keep, slot)).toMatchObject({ finished: false, ongoing: true, totalDays: 0, pct: 0, dayNumber: slot + 1, weekNumber: Math.floor(slot / 7) + 1 });
    }
    // Without the choice, the same position is still a finished program.
    expect(getProgramDayProgress(standard, { completedWorkouts: 16, totalWorkouts: 16 }, 28).finished).toBe(true);
  });
  it('keeps serving sessions past the last week', () => {
    // Day 28 is the first slot after the 4-week program: the week simply repeats.
    expect(getNextSession(standard, 27)?.day).toEqual(getNextSession(standard, -1)?.day);
  });
});

describe('ongoing programs — one week that repeats with no end', () => {
  // `standard` is 4 weeks of A,B,rest,C,rest,D,rest. The same program marked ongoing.
  const ongoing = { ...standard, ongoing: true, weeks: 52 };

  it('has no total, so nothing can ever be finished against it', () => {
    expect(getTotalTrainingDays(ongoing)).toBe(0);
    expect(getTotalTrainingDays(standard)).toBe(16); // unchanged for a fixed program
  });

  it('is never finished and shows no "of Y" or percentage, however long it has run', () => {
    for (const slot of [0, 6, 27, 28, 29, 364, 5000]) {
      const p = getProgramDayProgress(ongoing, { completedWorkouts: 4, totalWorkouts: 0 }, slot);
      expect(p).toMatchObject({ finished: false, ongoing: true, totalDays: 0, pct: 0, dayNumber: slot + 1, daysDone: slot, weekNumber: Math.floor(slot / 7) + 1 });
    }
    // The fixed program finishes at day 28, as before.
    expect(getProgramDayProgress(standard, { completedWorkouts: 16, totalWorkouts: 16 }, 28).finished).toBe(true);
  });

  it('is not finished even when an older enrollment still carries a reached total', () => {
    // Someone ran it to the end as a 4-week program; the admin then made it ongoing.
    const p = getProgramDayProgress(ongoing, { completedWorkouts: 16, totalWorkouts: 16 }, 28);
    expect(p.finished).toBe(false); expect(p.dayNumber).toBe(29); expect(p.weekNumber).toBe(5);
  });

  it('keeps serving the same week past where the fixed program would have ended', () => {
    // Slot 28 is week 5, day 1: the same session as slot 0.
    expect(getNextSession(ongoing, 27)?.day.label).toBe(getNextSession(ongoing, -1)?.day.label);
    const far = getNextSession(ongoing, 700 - 1);
    expect(far).not.toBeNull(); expect(far!.index).toBe(700);
    expect(countTrainingSlotsThrough(ongoing, 13)).toBe(8); // two weeks of four sessions
  });

  it('is not marked down by the matcher for its length', () => {
    const fixed = { ...MOCK_PROGRAMS[0], id: 'fx', weeks: 52 };
    const open = { ...MOCK_PROGRAMS[0], id: 'og', weeks: 52, ongoing: true };
    // A 4-week timeline: the 52-week fixed program is far off it; the ongoing one has no length to be off.
    const best = pickBestProgram([fixed, open], fixed.goal, fixed.level, fixed.daysPerWeek, undefined, undefined, 4);
    expect(best?.id).toBe('og');
  });
});

describe('ongoing programs — a cycle of several weeks that starts again', () => {
  const d = (label: string) => ({ label, isRest: false, exercises: [{ id: label, name: label, sets: 3, reps: 8 }] });
  const r = { label: 'Rest', isRest: true, exercises: [] };
  const wk = (tag: string) => [d(`${tag} A`), d(`${tag} B`), r, d(`${tag} C`), r, r, r];
  // Four weeks: weeks 1–2 "Base", week 3 "Build", week 4 "Peak". Then back to week 1.
  const cyc = {
    ...standard, ongoing: true, weeks: 52, cycleWeeks: 4, schedule: wk('Base'),
    phases: [
      { id: 'p1', label: 'Base', startWeek: 1, endWeek: 2, schedule: wk('Base') },
      { id: 'p2', label: 'Build', startWeek: 3, endWeek: 3, schedule: wk('Build') },
      { id: 'p3', label: 'Peak', startWeek: 4, endWeek: 4, schedule: wk('Peak') },
    ],
  } as unknown as typeof standard;
  const firstOfWeek = (week: number) => getNextSession(cyc, (week - 1) * 7 - 1)?.day.label;

  it('runs each week of the cycle, then starts again at week 1', () => {
    expect([1, 2, 3, 4].map(firstOfWeek)).toEqual(['Base A', 'Base A', 'Build A', 'Peak A']);
    expect([5, 6, 7, 8, 9].map(firstOfWeek)).toEqual(['Base A', 'Base A', 'Build A', 'Peak A', 'Base A']);
    expect(firstOfWeek(4 * 30 + 3)).toBe('Build A'); // 30 cycles later, week 3 is still week 3
  });

  it('reports the cycle and the week within it, and never finishes', () => {
    const at = (slot: number) => getProgramDayProgress(cyc, { completedWorkouts: 3, totalWorkouts: 0 }, slot);
    expect(at(0)).toMatchObject({ finished: false, ongoing: true, cycleWeeks: 4, cycleNumber: 1, weekInCycle: 1, weekNumber: 1 });
    expect(at(27)).toMatchObject({ cycleNumber: 1, weekInCycle: 4, finished: false });
    expect(at(28)).toMatchObject({ cycleNumber: 2, weekInCycle: 1, weekNumber: 5, finished: false, totalDays: 0, pct: 0 });
    expect(at(7 * 4 * 12 + 9)).toMatchObject({ cycleNumber: 13, weekInCycle: 2, finished: false });
  });

  it('counts sessions correctly across cycles and has no total', () => {
    expect(getTotalTrainingDays(cyc)).toBe(0);
    expect(countTrainingSlotsThrough(cyc, 27)).toBe(12); // four weeks of three sessions
    expect(countTrainingSlotsThrough(cyc, 55)).toBe(24); // two full cycles
  });

  it('leaves a one-week ongoing program and a fixed phased program as they were', () => {
    const single = { ...standard, ongoing: true, weeks: 52 };
    expect(getProgramDayProgress(single, { completedWorkouts: 0, totalWorkouts: 0 }, 30)).toMatchObject({ cycleWeeks: 1, cycleNumber: 5, weekInCycle: 1, weekNumber: 5 });
    // The same phases on a FIXED program do not wrap: past the last phase it keeps the last one.
    const fixedPhased = { ...cyc, ongoing: false, weeks: 4 } as unknown as typeof standard;
    expect(getNextSession(fixedPhased, 27)?.day.label).toBe('Peak A');
  });
});
