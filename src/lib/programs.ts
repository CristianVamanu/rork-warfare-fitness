/**
 * Built-in seed programs used as fallback when Firestore programs collection
 * is empty. Each program has a full 7-day weekly schedule (index 0 = Monday).
 */

import type { FitnessGoal, Program, ProgramDay } from '@/types';
import { cycleWeeksOf, cyclePosition } from './programLength';
import { programSessionMinutes, sessionLengthPenalty } from './sessionFit';
import { ageBracketFor } from '@/lib/ageBracket';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function rest(): ProgramDay {
  return { label: 'Rest', isRest: true, exercises: [] };
}

// ---------------------------------------------------------------------------
// Program definitions
// ---------------------------------------------------------------------------

export const MOCK_PROGRAMS: Program[] = [
  // ── P1: Powerlifting Foundations ─────────────────────────────────────────

  // ── P2: Hypertrophy Program ───────────────────────────────────────────────

  // ── P3: Beginner Full Body ────────────────────────────────────────────────

  // ── P4: Fat Loss HIIT ─────────────────────────────────────────────────────

  // ── P5: Commando Prep (Royal Marines-inspired) ───────────────────────────
  {
    id: 'p5',
    name: 'Commando Prep',
    // Built toward the published Royal Marines Candidate Preparation
    // standard: 30 push-ups, 40 sit-ups, 4 pull-ups minimum, and a 1.5-mile
    // run under 11:15. Track your numbers against these targets on the PT
    // Test page (Commando PT Test standard).
    description: 'Do you have what it takes to be a Royal Marines Commando? An 8-week base-building program toward the real published entry standard: 30 push-ups, 40 sit-ups, 4 pull-ups, and a 1.5-mile run under 11:15.',
    level: 'beginner',
    // 'general', not 'weight-loss'. This is Royal Marines selection prep — it
    // was labelled a fat-loss program and so won the fat-loss beginners that
    // Burn Ops (the actual fat-loss program) was built for, on a goal-match
    // bonus it did not deserve. Burn Ops won 2% of onboarding as a result.
    goal: 'general',
    weeks: 8,
    daysPerWeek: 4,
    isPublic: true,
    createdBy: 'system',
    exercises: [
      { id: 'p5-e1', name: 'Bodyweight Squat', sets: 3, reps: 15, restSeconds: 60, muscleGroup: 'legs' },
      { id: 'p5-e2', name: 'Push-Up', sets: 3, reps: 10, restSeconds: 60, muscleGroup: 'chest' },
      { id: 'p5-e3', name: '1.5-Mile Timed Run', sets: 1, reps: '1.5mi', restSeconds: 0, muscleGroup: 'cardio', isCardio: true },
      { id: 'p5-e4', name: 'Sit-Up', sets: 3, reps: 20, restSeconds: 45, muscleGroup: 'core' },
    ],
    schedule: [
      {
        label: 'Fireteam Fitness Test',
        isRest: false,
        exercises: [
          { id: 'p5-e1', name: 'Bodyweight Squat', sets: 3, reps: 15, restSeconds: 60, muscleGroup: 'legs' },
          { id: 'p5-e2', name: 'Push-Up', sets: 3, reps: 10, restSeconds: 60, muscleGroup: 'chest', notes: 'Build toward 30 in one set — the Commando PT Test standard.' },
          { id: 'p5-e4', name: 'Sit-Up', sets: 3, reps: 20, restSeconds: 45, muscleGroup: 'core', notes: 'Build toward 40 in one set — the Commando PT Test standard.' },
          { id: 'p5-e6', name: 'Plank', sets: 3, reps: 30, restSeconds: 45, muscleGroup: 'core' },
        ],
      },
      {
        label: 'Pull-Up Foundation',
        isRest: false,
        exercises: [
          { id: 'p5-e12', name: 'Assisted Pull-Up', sets: 4, reps: 6, restSeconds: 75, muscleGroup: 'back', notes: 'Progress toward 4 strict pull-ups unassisted — the Commando PT Test minimum.' },
          { id: 'p5-e5', name: 'Dumbbell Row', sets: 3, reps: 12, restSeconds: 60, muscleGroup: 'back' },
          { id: 'p5-e7', name: 'Walking Lunge', sets: 3, reps: 16, restSeconds: 60, muscleGroup: 'legs' },
        ],
      },
      rest(),
      {
        label: 'Circuit Training',
        isRest: false,
        exercises: [
          { id: 'p5-e9', name: 'Jumping Jack', sets: 4, reps: 30, restSeconds: 30, muscleGroup: 'cardio' },
          { id: 'p5-e2', name: 'Push-Up', sets: 3, reps: 12, restSeconds: 60, muscleGroup: 'chest' },
          { id: 'p5-e1', name: 'Bodyweight Squat', sets: 3, reps: 18, restSeconds: 60, muscleGroup: 'legs' },
          { id: 'p5-e6', name: 'Plank', sets: 3, reps: 40, restSeconds: 45, muscleGroup: 'core' },
        ],
      },
      rest(),
      {
        label: 'Standard Test Day',
        isRest: false,
        exercises: [
          { id: 'p5-e3', name: '1.5-Mile Timed Run', sets: 1, reps: '1.5mi', restSeconds: 0, muscleGroup: 'cardio', isCardio: true, notes: 'Target: under 11:15. Log your time on the PT Test page.' },
          { id: 'p5-e10', name: 'Dumbbell Goblet Squat', sets: 3, reps: 12, restSeconds: 75, muscleGroup: 'legs' },
          { id: 'p5-e11', name: 'Dumbbell Shoulder Press', sets: 3, reps: 10, restSeconds: 75, muscleGroup: 'shoulders' },
        ],
      },
      rest(),
    ],
  },

  // ── P6: Ranger Assessment (US Army Rangers-inspired) ─────────────────────

  // ── P7: Recon Fit (Marine Force Recon-inspired) ──────────────────────────

  // ── P8: Spetsnaz Strength (Russian Spetsnaz-inspired) ────────────────────
  {
    id: 'p8',
    name: 'Spetsnaz Selection Prep',
    // Built backward from the actual published (unclassified) Spetsnaz
    // selection PT standard — 20 strict pull-ups, 90 push-ups in 2 minutes,
    // and a 3km run under 10:30 — so "you could pass it" is a real claim
    // this program is periodized toward, not just branding. Track your
    // numbers against these exact targets on the PT Test page (Spetsnaz
    // Selection standard).
    description: 'Do you have what it takes to be Spetsnaz? A 10-week program built to get you to the real published entry standard: 20 pull-ups, 90 push-ups in 2 minutes, and a sub-10:30 3km run.',
    level: 'advanced',
    goal: 'endurance',
    weeks: 10,
    daysPerWeek: 5,
    isPublic: true,
    createdBy: 'system',
    exercises: [
      { id: 'p8-e1', name: 'Pull-Up Ladder', sets: 5, reps: 'ladder to failure', restSeconds: 90, muscleGroup: 'back' },
      { id: 'p8-e2', name: 'Push-Up EMOM', sets: 10, reps: 'max in 40s', restSeconds: 20, muscleGroup: 'chest' },
      { id: 'p8-e3', name: '3km Tempo Run', sets: 1, reps: '3km', restSeconds: 0, muscleGroup: 'cardio', isCardio: true },
      { id: 'p8-e4', name: 'Barbell Back Squat', sets: 5, reps: 5, restSeconds: 180, muscleGroup: 'legs' },
    ],
    schedule: [
      {
        label: 'Pull-Up Density',
        isRest: false,
        exercises: [
          { id: 'p8-e1', name: 'Pull-Up Ladder', sets: 5, reps: 'ladder to failure', restSeconds: 90, muscleGroup: 'back', notes: 'Build toward 20 strict reps: ladder 1-2-3...up until you can no longer add a rung.' },
          { id: 'p8-e5', name: 'Barbell Row', sets: 4, reps: 8, restSeconds: 120, muscleGroup: 'back' },
          { id: 'p8-e6', name: 'Hanging Leg Raise', sets: 4, reps: 15, restSeconds: 60, muscleGroup: 'core' },
        ],
      },
      {
        label: 'Push-Up Endurance + Intervals',
        isRest: false,
        exercises: [
          { id: 'p8-e2', name: 'Push-Up EMOM', sets: 10, reps: 'max in 40s', restSeconds: 20, muscleGroup: 'chest', notes: 'Target: 90+ total reps across the set inside 2 minutes of work.' },
          { id: 'p8-e7', name: 'Bench Press', sets: 4, reps: 8, restSeconds: 90, muscleGroup: 'chest' },
          { id: 'p8-e8', name: '400m Run Intervals', sets: 8, reps: '0.4km', restSeconds: 90, muscleGroup: 'cardio', isCardio: true },
          { id: 'p8-e9', name: 'Plank', sets: 4, reps: '60s', restSeconds: 45, muscleGroup: 'core' },
        ],
      },
      rest(),
      {
        label: 'Heavy Strength (Durability Base)',
        isRest: false,
        exercises: [
          { id: 'p8-e4', name: 'Barbell Back Squat', sets: 5, reps: 5, restSeconds: 180, muscleGroup: 'legs' },
          { id: 'p8-e10', name: 'Deadlift', sets: 5, reps: 5, restSeconds: 180, muscleGroup: 'back' },
          { id: 'p8-e11', name: 'Overhead Press', sets: 4, reps: 8, restSeconds: 90, muscleGroup: 'shoulders' },
        ],
      },
      {
        label: '3km Tempo + Grip Conditioning',
        isRest: false,
        exercises: [
          { id: 'p8-e3', name: '3km Tempo Run', sets: 1, reps: '3km', restSeconds: 0, muscleGroup: 'cardio', isCardio: true, notes: 'Run at goal pace: aim for sub-3:30/km to build toward the 10:30 standard.' },
          { id: 'p8-e12', name: "Farmer's Carry", sets: 4, reps: '40m', restSeconds: 75, muscleGroup: 'full-body' },
          { id: 'p8-e13', name: 'Kettlebell Swing', sets: 5, reps: 20, restSeconds: 60, muscleGroup: 'full-body' },
        ],
      },
      {
        label: 'Standard Test Day',
        isRest: false,
        exercises: [
          { id: 'p8-e14', name: 'Push-Up Max Test', sets: 1, reps: 'AMRAP in 2min', restSeconds: 0, muscleGroup: 'chest', notes: 'Target: 90+ reps. Log your number on the PT Test page.' },
          { id: 'p8-e15', name: 'Pull-Up Max Test', sets: 1, reps: 'AMRAP', restSeconds: 0, muscleGroup: 'back', notes: 'Target: 20+ strict reps. Log your number on the PT Test page.' },
          { id: 'p8-e16', name: 'Burpee', sets: 4, reps: 15, restSeconds: 60, muscleGroup: 'full-body' },
          { id: 'p8-e17', name: 'Russian Twist', sets: 4, reps: 20, restSeconds: 45, muscleGroup: 'core' },
        ],
      },
      rest(),
    ],
  },

  // ── P9: KSK Hybrid (German KSK-inspired) ─────────────────────────────────

  // ── P10: Legion Endurance (French Foreign Legion-inspired) ───────────────

  // ── P11: Commando Combatives (IDF-inspired) ──────────────────────────────

  // ── P12: SEAL Selection (US Navy SEALs-inspired) ─────────────────────────

  // ── P13: SAS Selection (British SAS-inspired) ────────────────────────────
  {
    id: 'p13',
    name: 'SAS Selection',
    // Built toward the published SAS Combat Fitness Test run standard: 2
    // miles under 18:00. Track your time on the PT Test page (SAS
    // Selection standard).
    description: 'Do you have what it takes to pass SAS Selection? A 12-week flagship program built around the real published Combat Fitness Test standard: a 2-mile run under 18:00, backed by the ruck-mile volume the Fan Dance demands.',
    level: 'advanced',
    goal: 'endurance',
    weeks: 12,
    daysPerWeek: 6,
    isPublic: true,
    createdBy: 'system',
    exercises: [
      { id: 'p13-e1', name: 'Weighted Ruck March', sets: 1, reps: '8 miles', restSeconds: 0, muscleGroup: 'cardio', isCardio: true },
      { id: 'p13-e2', name: 'Pull-Up', sets: 5, reps: 10, restSeconds: 90, muscleGroup: 'back' },
      { id: 'p13-e3', name: 'Barbell Back Squat', sets: 5, reps: 5, restSeconds: 150, muscleGroup: 'legs' },
      { id: 'p13-e4', name: 'Farmer’s Carry', sets: 4, reps: '50m', restSeconds: 75, muscleGroup: 'full-body' },
    ],
    schedule: [
      {
        label: 'Big Ruck',
        isRest: false,
        exercises: [
          { id: 'p13-e1', name: 'Weighted Ruck March', sets: 1, reps: '10 miles', restSeconds: 0, muscleGroup: 'cardio', isCardio: true },
        ],
      },
      {
        label: 'Strength A',
        isRest: false,
        exercises: [
          { id: 'p13-e3', name: 'Barbell Back Squat', sets: 5, reps: 5, restSeconds: 150, muscleGroup: 'legs' },
          { id: 'p13-e2', name: 'Pull-Up', sets: 5, reps: 10, restSeconds: 90, muscleGroup: 'back' },
          { id: 'p13-e5', name: 'Overhead Press', sets: 4, reps: 8, restSeconds: 90, muscleGroup: 'shoulders' },
        ],
      },
      {
        label: 'Hill Run',
        isRest: false,
        exercises: [
          { id: 'p13-e6', name: 'Hill Sprint Intervals', sets: 8, reps: 1, restSeconds: 90, muscleGroup: 'cardio', isCardio: true },
          { id: 'p13-e12', name: '2-Mile Timed Run', sets: 1, reps: '2mi', restSeconds: 0, muscleGroup: 'cardio', isCardio: true, notes: 'Target: under 18:00 — the SAS Combat Fitness Test standard. Log your time on the PT Test page.' },
        ],
      },
      {
        label: 'Strength B',
        isRest: false,
        exercises: [
          { id: 'p13-e7', name: 'Deadlift', sets: 5, reps: 5, restSeconds: 150, muscleGroup: 'back' },
          { id: 'p13-e4', name: 'Farmer’s Carry', sets: 4, reps: '50m', restSeconds: 75, muscleGroup: 'full-body' },
          { id: 'p13-e8', name: 'Weighted Dip', sets: 4, reps: 10, restSeconds: 90, muscleGroup: 'chest' },
        ],
      },
      {
        label: 'Ruck March',
        isRest: false,
        exercises: [
          { id: 'p13-e1', name: 'Weighted Ruck March', sets: 1, reps: '8 miles', restSeconds: 0, muscleGroup: 'cardio', isCardio: true },
        ],
      },
      {
        label: 'Bodyweight Endurance',
        isRest: false,
        exercises: [
          { id: 'p13-e9', name: 'Push-Up', sets: 5, reps: 25, restSeconds: 60, muscleGroup: 'chest' },
          { id: 'p13-e10', name: 'Sit-Up', sets: 5, reps: 25, restSeconds: 45, muscleGroup: 'core' },
          { id: 'p13-e11', name: 'Burpee', sets: 5, reps: 15, restSeconds: 60, muscleGroup: 'full-body' },
        ],
      },
      rest(),
    ],
  },

  // ── P14: PJ Conditioning (Air Force Pararescue-inspired) ─────────────────
  {
    id: 'p14',
    name: 'PJ Conditioning',
    // Built toward the published Air Force Pararescue (PJ) PAST standard:
    // 10 pull-ups. Track your number on the PT Test page (PJ Indoc Prep
    // standard).
    description: 'Do you have what it takes to be a PJ? A 10-week hybrid strength/endurance/swim program toward the real published PAST standard: 10 pull-ups, alongside the swim and ruck conditioning the full indoc demands.',
    level: 'advanced',
    goal: 'general',
    weeks: 10,
    daysPerWeek: 6,
    isPublic: true,
    createdBy: 'system',
    exercises: [
      { id: 'p14-e1', name: 'Timed Swim / Row Machine', sets: 1, reps: '800m', restSeconds: 0, muscleGroup: 'cardio', isCardio: true },
      { id: 'p14-e2', name: 'Pull-Up', sets: 4, reps: 12, restSeconds: 90, muscleGroup: 'back' },
      { id: 'p14-e3', name: 'Barbell Back Squat', sets: 4, reps: 8, restSeconds: 120, muscleGroup: 'legs' },
      { id: 'p14-e4', name: 'Weighted Ruck March', sets: 1, reps: '5 miles', restSeconds: 0, muscleGroup: 'cardio', isCardio: true },
    ],
    schedule: [
      {
        label: 'Swim Conditioning',
        isRest: false,
        exercises: [
          { id: 'p14-e1', name: 'Timed Swim / Row Machine', sets: 1, reps: '800m', restSeconds: 0, muscleGroup: 'cardio', isCardio: true },
          { id: 'p14-e5', name: 'Plank', sets: 3, reps: 60, restSeconds: 45, muscleGroup: 'core' },
        ],
      },
      {
        label: 'Full Body Strength',
        isRest: false,
        exercises: [
          { id: 'p14-e3', name: 'Barbell Back Squat', sets: 4, reps: 8, restSeconds: 120, muscleGroup: 'legs' },
          { id: 'p14-e2', name: 'Pull-Up', sets: 4, reps: 12, restSeconds: 90, muscleGroup: 'back', notes: 'Build toward 10+ reps — the PAST standard.' },
          { id: 'p14-e6', name: 'Dumbbell Bench Press', sets: 4, reps: 10, restSeconds: 90, muscleGroup: 'chest' },
        ],
      },
      {
        label: 'Ruck March',
        isRest: false,
        exercises: [
          { id: 'p14-e4', name: 'Weighted Ruck March', sets: 1, reps: '5 miles', restSeconds: 0, muscleGroup: 'cardio', isCardio: true },
        ],
      },
      {
        label: 'Interval Conditioning',
        isRest: false,
        exercises: [
          { id: 'p14-e7', name: 'Burpee', sets: 5, reps: 15, restSeconds: 60, muscleGroup: 'full-body' },
          { id: 'p14-e8', name: 'Kettlebell Swing', sets: 4, reps: 20, restSeconds: 60, muscleGroup: 'full-body' },
        ],
      },
      {
        label: 'Swim + Core',
        isRest: false,
        exercises: [
          { id: 'p14-e1', name: 'Timed Swim / Row Machine', sets: 1, reps: '600m', restSeconds: 0, muscleGroup: 'cardio', isCardio: true },
          { id: 'p14-e9', name: 'Hanging Leg Raise', sets: 4, reps: 15, restSeconds: 60, muscleGroup: 'core' },
        ],
      },
      {
        label: 'Standard Test Day',
        isRest: false,
        exercises: [
          { id: 'p14-e10', name: 'Pull-Up Max Test', sets: 1, reps: 'AMRAP', restSeconds: 0, muscleGroup: 'back', notes: 'Target: 10+ reps — the PAST standard. Log your number on the PT Test page.' },
          { id: 'p14-e11', name: 'Steady-State Run', sets: 1, reps: '3 miles', restSeconds: 0, muscleGroup: 'cardio', isCardio: true },
        ],
      },
      rest(),
    ],
  },

  // ── P15: Burn Ops — 90-Day Fat Loss Protocol ──────────────────────────
  // Adapted from a user-supplied "Burn Ops" program doc that leaned on a
  // 1-meal-a-day / 1200kcal protocol and framed hunger/withdrawal symptoms
  // as things to push through — not safe to ship as-is. Kept everything
  // that WAS good: the 3-phase progressive structure (foundation ->
  // escalation -> full-send), the actual exercise programming (circuits ->
  // split routine -> giant sets/drop sets/HIIT), daily cardio, and the
  // military "mission" branding. Nutrition guidance in the description
  // points to the app's own calorie calculator (a real moderate deficit)
  // instead of the extreme-restriction protocol from the source doc.
  {
    id: 'p15',
    name: 'Burn Ops: 90-Day Fat Loss Protocol',
    description: 'A 90-day, 3-phase mission built to strip fat and build real conditioning — for men and women, home-friendly (dumbbells + bodyweight, no gym required).\n\nPhase 1 (Weeks 1-4): Foundation. Bodyweight circuits + daily cardio — build consistency and a real mind-muscle connection.\n\nPhase 2 (Weeks 5-7): Escalation. A structured push/pull/legs split with dumbbells — more volume, more intensity.\n\nWeek 8: Deload. A lighter recovery week — same movements, less volume — before the hardest block. Don\'t skip it, it\'s what makes Phase 3 sustainable instead of a burnout risk.\n\nPhase 3 (Weeks 9-13): Full Send. Giant sets, drop sets, and HIIT finishers — your hardest block, built on the base you already earned.\n\nPair this with a moderate calorie deficit (your Nutrition tab already calculates yours) and daily movement — that combo, not starvation, is what actually burns fat and keeps it off.\n\nProgress checkpoints: weigh in once a week, same day and time, and track the trend — not any single day. If your weight hasn\'t moved over 2 straight weeks, tighten your calorie target slightly or add 10-15 minutes to your daily cardio before changing anything else. And once your dumbbell exercises feel easy at the top of the rep range, add weight — the notes on each exercise tell you when.',
    level: 'beginner',
    goal: 'weight-loss',
    weeks: 13,
    daysPerWeek: 6,
    isPublic: true,
    createdBy: 'system',
    exercises: [
      { id: 'p15-e1', name: 'Push-Up', sets: 3, reps: 12, restSeconds: 60, muscleGroup: 'chest' },
      { id: 'p15-e2', name: 'Bodyweight Squat', sets: 3, reps: 15, restSeconds: 60, muscleGroup: 'legs' },
      { id: 'p15-e3', name: 'Plank', sets: 3, reps: '30s', restSeconds: 45, muscleGroup: 'core' },
      { id: 'p15-e4', name: 'Brisk Walk', sets: 1, reps: 45, restSeconds: 0, muscleGroup: 'cardio', isCardio: true },
      { id: 'p15-e5', name: 'Dumbbell Bench Press', sets: 3, reps: 12, restSeconds: 75, muscleGroup: 'chest' },
      { id: 'p15-e6', name: 'Dumbbell Row', sets: 3, reps: 12, restSeconds: 75, muscleGroup: 'back' },
      { id: 'p15-e7', name: 'Goblet Squat', sets: 3, reps: 15, restSeconds: 75, muscleGroup: 'legs' },
      { id: 'p15-e8', name: 'Burpee', sets: 3, reps: 12, restSeconds: 45, muscleGroup: 'full-body' },
    ],
    // phases[0]'s full 7-day schedule doubles as the top-level `schedule`
    // fallback for any older code path that reads program.schedule directly
    // instead of going through phases (e.g. the program detail page's
    // weekly-training-day count) — this was previously truncated to just
    // 2 of the 7 days, making that count read "1 workout day" instead of 5.
    schedule: [
      { label: 'Full-Body Circuit A', isRest: false, exercises: [
        { id: 'p15-e1', name: 'Push-Up', sets: 3, reps: 12, restSeconds: 60, muscleGroup: 'chest' },
        { id: 'p15-e2', name: 'Bodyweight Squat', sets: 3, reps: 15, restSeconds: 60, muscleGroup: 'legs' },
        { id: 'p15-e3', name: 'Plank', sets: 3, reps: '30s', restSeconds: 45, muscleGroup: 'core' },
        { id: 'p15-e9', name: 'Glute Bridge', sets: 3, reps: 15, restSeconds: 45, muscleGroup: 'legs' },
        { id: 'p15-e10', name: 'Mountain Climbers', sets: 3, reps: 20, restSeconds: 45, muscleGroup: 'core' },
      ] },
      { label: 'Cardio + Core', isRest: false, exercises: [
        { id: 'p15-e4', name: 'Brisk Walk', sets: 1, reps: 45, restSeconds: 0, muscleGroup: 'cardio', isCardio: true },
        { id: 'p15-e3', name: 'Plank', sets: 3, reps: '30s', restSeconds: 45, muscleGroup: 'core' },
        { id: 'p15-e11', name: 'Bicycle Crunch', sets: 3, reps: 20, restSeconds: 45, muscleGroup: 'core' },
      ] },
      { label: 'Full-Body Circuit B', isRest: false, exercises: [
        { id: 'p15-e12', name: 'Reverse Lunge', sets: 3, reps: 12, restSeconds: 60, muscleGroup: 'legs' },
        { id: 'p15-e13', name: 'Incline Push-Up', sets: 3, reps: 12, restSeconds: 60, muscleGroup: 'chest' },
        { id: 'p15-e14', name: 'Superman', sets: 3, reps: 15, restSeconds: 45, muscleGroup: 'back' },
        { id: 'p15-e15', name: 'Side Plank', sets: 3, reps: '20s', restSeconds: 45, muscleGroup: 'core' },
        { id: 'p15-e16', name: 'Jumping Jacks', sets: 3, reps: 1, restSeconds: 30, muscleGroup: 'cardio', isCardio: true, cardioDurationSeconds: 30 },
      ] },
      rest(),
      { label: 'Full-Body Circuit C', isRest: false, exercises: [
        { id: 'p15-e1', name: 'Push-Up', sets: 3, reps: 15, restSeconds: 60, muscleGroup: 'chest' },
        { id: 'p15-e2', name: 'Bodyweight Squat', sets: 3, reps: 18, restSeconds: 60, muscleGroup: 'legs' },
        { id: 'p15-e9', name: 'Glute Bridge', sets: 3, reps: 18, restSeconds: 45, muscleGroup: 'legs' },
        { id: 'p15-e10', name: 'Mountain Climbers', sets: 3, reps: 25, restSeconds: 45, muscleGroup: 'core' },
        { id: 'p15-e3', name: 'Plank', sets: 3, reps: '40s', restSeconds: 45, muscleGroup: 'core' },
      ] },
      { label: 'Cardio + Mobility', isRest: false, exercises: [
        { id: 'p15-e4', name: 'Brisk Walk', sets: 1, reps: 60, restSeconds: 0, muscleGroup: 'cardio', isCardio: true, notes: 'Follow with 5-10 min of light stretching.' },
      ] },
      rest(),
    ],
    phases: [
      {
        id: 'p15-ph1',
        label: 'Phase 1: Foundation',
        startWeek: 1,
        endWeek: 4,
        schedule: [
          { label: 'Full-Body Circuit A', isRest: false, exercises: [
            { id: 'p15-e1', name: 'Push-Up', sets: 3, reps: 12, restSeconds: 60, muscleGroup: 'chest' },
            { id: 'p15-e2', name: 'Bodyweight Squat', sets: 3, reps: 15, restSeconds: 60, muscleGroup: 'legs' },
            { id: 'p15-e3', name: 'Plank', sets: 3, reps: '30s', restSeconds: 45, muscleGroup: 'core' },
            { id: 'p15-e9', name: 'Glute Bridge', sets: 3, reps: 15, restSeconds: 45, muscleGroup: 'legs' },
            { id: 'p15-e10', name: 'Mountain Climbers', sets: 3, reps: 20, restSeconds: 45, muscleGroup: 'core' },
          ] },
          { label: 'Cardio + Core', isRest: false, exercises: [
            { id: 'p15-e4', name: 'Brisk Walk', sets: 1, reps: 45, restSeconds: 0, muscleGroup: 'cardio', isCardio: true },
            { id: 'p15-e3', name: 'Plank', sets: 3, reps: '30s', restSeconds: 45, muscleGroup: 'core' },
            { id: 'p15-e11', name: 'Bicycle Crunch', sets: 3, reps: 20, restSeconds: 45, muscleGroup: 'core' },
          ] },
          { label: 'Full-Body Circuit B', isRest: false, exercises: [
            { id: 'p15-e12', name: 'Reverse Lunge', sets: 3, reps: 12, restSeconds: 60, muscleGroup: 'legs' },
            { id: 'p15-e13', name: 'Incline Push-Up', sets: 3, reps: 12, restSeconds: 60, muscleGroup: 'chest' },
            { id: 'p15-e14', name: 'Superman', sets: 3, reps: 15, restSeconds: 45, muscleGroup: 'back' },
            { id: 'p15-e15', name: 'Side Plank', sets: 3, reps: '20s', restSeconds: 45, muscleGroup: 'core' },
            { id: 'p15-e16', name: 'Jumping Jacks', sets: 3, reps: 1, restSeconds: 30, muscleGroup: 'cardio', isCardio: true, cardioDurationSeconds: 30 },
          ] },
          rest(),
          { label: 'Full-Body Circuit C', isRest: false, exercises: [
            { id: 'p15-e1', name: 'Push-Up', sets: 3, reps: 15, restSeconds: 60, muscleGroup: 'chest' },
            { id: 'p15-e2', name: 'Bodyweight Squat', sets: 3, reps: 18, restSeconds: 60, muscleGroup: 'legs' },
            { id: 'p15-e9', name: 'Glute Bridge', sets: 3, reps: 18, restSeconds: 45, muscleGroup: 'legs' },
            { id: 'p15-e10', name: 'Mountain Climbers', sets: 3, reps: 25, restSeconds: 45, muscleGroup: 'core' },
            { id: 'p15-e3', name: 'Plank', sets: 3, reps: '40s', restSeconds: 45, muscleGroup: 'core' },
          ] },
          { label: 'Cardio + Mobility', isRest: false, exercises: [
            { id: 'p15-e4', name: 'Brisk Walk', sets: 1, reps: 60, restSeconds: 0, muscleGroup: 'cardio', isCardio: true, notes: 'Follow with 5-10 min of light stretching.' },
          ] },
          rest(),
        ],
      },
      {
        id: 'p15-ph2',
        label: 'Phase 2: Escalation',
        startWeek: 5,
        endWeek: 7,
        schedule: [
          { label: 'Chest + Triceps + Core', isRest: false, exercises: [
            { id: 'p15-e5', name: 'Dumbbell Bench Press', sets: 3, reps: 12, restSeconds: 75, muscleGroup: 'chest', notes: 'Progressive overload: once you complete all 3 sets of 12 with good form, add weight next session.' },
            { id: 'p15-e17', name: 'Dumbbell Flye', sets: 3, reps: 12, restSeconds: 60, muscleGroup: 'chest', notes: 'Add weight once all sets hit 12 reps cleanly.' },
            { id: 'p15-e18', name: 'Tricep Dip', sets: 3, reps: 12, restSeconds: 60, muscleGroup: 'arms' },
            { id: 'p15-e3', name: 'Plank', sets: 3, reps: '45s', restSeconds: 45, muscleGroup: 'core' },
          ] },
          { label: 'Back + Biceps + Core', isRest: false, exercises: [
            { id: 'p15-e6', name: 'Dumbbell Row', sets: 3, reps: 12, restSeconds: 75, muscleGroup: 'back', notes: 'Progressive overload: once you complete all 3 sets of 12 with good form, add weight next session.' },
            { id: 'p15-e19', name: 'Renegade Row', sets: 3, reps: 10, restSeconds: 60, muscleGroup: 'back' },
            { id: 'p15-e20', name: 'Dumbbell Bicep Curl', sets: 3, reps: 12, restSeconds: 60, muscleGroup: 'arms', notes: 'Add weight once all sets hit 12 reps cleanly.' },
            { id: 'p15-e21', name: 'Russian Twist', sets: 3, reps: 20, restSeconds: 45, muscleGroup: 'core' },
          ] },
          { label: 'Legs + Shoulders + Core', isRest: false, exercises: [
            { id: 'p15-e7', name: 'Goblet Squat', sets: 3, reps: 15, restSeconds: 75, muscleGroup: 'legs', notes: 'Progressive overload: once you complete all 3 sets of 15 with good form, add weight next session.' },
            { id: 'p15-e22', name: 'Dumbbell Romanian Deadlift', sets: 3, reps: 12, restSeconds: 75, muscleGroup: 'legs' },
            { id: 'p15-e23', name: 'Dumbbell Shoulder Press', sets: 3, reps: 12, restSeconds: 75, muscleGroup: 'shoulders', notes: 'Add weight once all sets hit 12 reps cleanly.' },
            { id: 'p15-e24', name: 'Lateral Raise', sets: 3, reps: 15, restSeconds: 45, muscleGroup: 'shoulders' },
          ] },
          { label: 'Cardio + Core', isRest: false, exercises: [
            { id: 'p15-e4', name: 'Brisk Walk / Light Jog', sets: 1, reps: 45, restSeconds: 0, muscleGroup: 'cardio', isCardio: true },
            { id: 'p15-e25', name: 'Lying Leg Raise', sets: 3, reps: 15, restSeconds: 45, muscleGroup: 'core' },
          ] },
          { label: 'Full-Body Functional', isRest: false, exercises: [
            { id: 'p15-e8', name: 'Burpee', sets: 3, reps: 12, restSeconds: 45, muscleGroup: 'full-body' },
            { id: 'p15-e26', name: 'Dumbbell Swing', sets: 3, reps: 15, restSeconds: 60, muscleGroup: 'full-body', notes: 'Add weight once all sets hit 15 reps cleanly.' },
            { id: 'p15-e1', name: 'Push-Up', sets: 3, reps: 15, restSeconds: 60, muscleGroup: 'chest' },
            { id: 'p15-e10', name: 'Mountain Climbers', sets: 3, reps: 25, restSeconds: 45, muscleGroup: 'core' },
          ] },
          { label: 'Light Cardio + Mobility', isRest: false, exercises: [
            { id: 'p15-e4', name: 'Brisk Walk', sets: 1, reps: 30, restSeconds: 0, muscleGroup: 'cardio', isCardio: true, notes: 'Follow with 10 min of mobility work.' },
          ] },
          rest(),
        ],
      },
      // Deload — a single lighter week between the two escalating blocks.
      // Phase 2 -> Phase 3 goes straight from moderate dumbbell training
      // into giant sets/drop sets/HIIT at 6 days/week; without a break
      // between them, someone who was doing bodyweight circuits a month
      // earlier is at real risk of burnout or injury before Phase 3 even
      // starts. Same movement patterns, ~60% of the volume, so it still
      // feels like training, not a dead week.
      {
        id: 'p15-deload',
        label: 'Deload / Recovery Week',
        startWeek: 8,
        endWeek: 8,
        schedule: [
          { label: 'Light Full-Body', isRest: false, exercises: [
            { id: 'p15-e5', name: 'Dumbbell Bench Press', sets: 2, reps: 10, restSeconds: 90, muscleGroup: 'chest', notes: 'Deload week — lighter weight, focus on form and recovery.' },
            { id: 'p15-e7', name: 'Goblet Squat', sets: 2, reps: 12, restSeconds: 90, muscleGroup: 'legs' },
            { id: 'p15-e3', name: 'Plank', sets: 2, reps: '30s', restSeconds: 45, muscleGroup: 'core' },
          ] },
          { label: 'Light Cardio', isRest: false, exercises: [
            { id: 'p15-e4', name: 'Brisk Walk', sets: 1, reps: 40, restSeconds: 0, muscleGroup: 'cardio', isCardio: true },
          ] },
          { label: 'Light Full-Body', isRest: false, exercises: [
            { id: 'p15-e6', name: 'Dumbbell Row', sets: 2, reps: 10, restSeconds: 90, muscleGroup: 'back', notes: 'Deload week — lighter weight, focus on form and recovery.' },
            { id: 'p15-e23', name: 'Dumbbell Shoulder Press', sets: 2, reps: 10, restSeconds: 90, muscleGroup: 'shoulders' },
            { id: 'p15-e9', name: 'Glute Bridge', sets: 2, reps: 15, restSeconds: 45, muscleGroup: 'legs' },
          ] },
          rest(),
          { label: 'Light Cardio + Mobility', isRest: false, exercises: [
            { id: 'p15-e4', name: 'Brisk Walk', sets: 1, reps: 30, restSeconds: 0, muscleGroup: 'cardio', isCardio: true, notes: 'Follow with 10-15 min of stretching or foam rolling.' },
          ] },
          rest(),
          rest(),
        ],
      },
      {
        id: 'p15-ph3',
        label: 'Phase 3: Full Send',
        startWeek: 9,
        endWeek: 13,
        schedule: [
          { label: 'Chest + HIIT', isRest: false, exercises: [
            { id: 'p15-e5', name: 'Dumbbell Bench Press', sets: 3, reps: 10, restSeconds: 20, muscleGroup: 'chest', notes: 'Giant set — go straight into the next exercise.' },
            { id: 'p15-e27', name: 'Incline Dumbbell Press', sets: 3, reps: 10, restSeconds: 20, muscleGroup: 'chest', notes: 'Giant set, part 2.' },
            { id: 'p15-e1', name: 'Push-Up', sets: 3, reps: 'to failure', restSeconds: 90, muscleGroup: 'chest', notes: 'Giant set, part 3 — then rest.' },
            { id: 'p15-e10', name: 'Mountain Climbers', sets: 4, reps: 1, restSeconds: 30, muscleGroup: 'cardio', isCardio: true, cardioDurationSeconds: 30, notes: 'HIIT finisher.' },
            { id: 'p15-e8', name: 'Burpee', sets: 4, reps: 1, restSeconds: 30, muscleGroup: 'full-body', isCardio: true, cardioDurationSeconds: 30 },
          ] },
          { label: 'Back + HIIT', isRest: false, exercises: [
            { id: 'p15-e6', name: 'Dumbbell Row', sets: 3, reps: 10, restSeconds: 20, muscleGroup: 'back', notes: 'Giant set — go straight into the next exercise.' },
            { id: 'p15-e19', name: 'Renegade Row', sets: 3, reps: 10, restSeconds: 20, muscleGroup: 'back', notes: 'Giant set, part 2.' },
            { id: 'p15-e14', name: 'Superman', sets: 3, reps: 15, restSeconds: 90, muscleGroup: 'back', notes: 'Giant set, part 3 — then rest.' },
            { id: 'p15-e28', name: 'Jumping Lunges', sets: 4, reps: 1, restSeconds: 30, muscleGroup: 'cardio', isCardio: true, cardioDurationSeconds: 30, notes: 'HIIT finisher.' },
            { id: 'p15-e29', name: 'High Knees', sets: 4, reps: 1, restSeconds: 30, muscleGroup: 'cardio', isCardio: true, cardioDurationSeconds: 30 },
          ] },
          { label: 'Legs + Core + HIIT', isRest: false, exercises: [
            { id: 'p15-e7', name: 'Goblet Squat', sets: 3, reps: 12, restSeconds: 20, muscleGroup: 'legs', notes: 'Giant set — go straight into the next exercise.' },
            { id: 'p15-e30', name: 'Walking Lunge', sets: 3, reps: 12, restSeconds: 20, muscleGroup: 'legs', notes: 'Giant set, part 2.' },
            { id: 'p15-e31', name: 'Jump Squat', sets: 3, reps: 12, restSeconds: 90, muscleGroup: 'legs', notes: 'Giant set, part 3 — then rest.' },
            { id: 'p15-e10', name: 'Mountain Climbers', sets: 4, reps: 1, restSeconds: 30, muscleGroup: 'cardio', isCardio: true, cardioDurationSeconds: 30, notes: 'HIIT finisher.' },
            { id: 'p15-e8', name: 'Burpee', sets: 4, reps: 1, restSeconds: 30, muscleGroup: 'full-body', isCardio: true, cardioDurationSeconds: 30 },
          ] },
          { label: 'Shoulders + Arms + HIIT', isRest: false, exercises: [
            { id: 'p15-e23', name: 'Dumbbell Shoulder Press', sets: 3, reps: 10, restSeconds: 20, muscleGroup: 'shoulders', notes: 'Giant set — go straight into the next exercise.' },
            { id: 'p15-e24', name: 'Lateral Raise', sets: 3, reps: 12, restSeconds: 90, muscleGroup: 'shoulders', notes: 'Giant set, part 2 — then rest.' },
            { id: 'p15-e20', name: 'Dumbbell Bicep Curl', sets: 3, reps: 12, restSeconds: 15, muscleGroup: 'arms', notes: 'Superset — go straight into the next exercise.' },
            { id: 'p15-e18', name: 'Tricep Dip', sets: 3, reps: 12, restSeconds: 90, muscleGroup: 'arms', notes: 'Superset, part 2 — then rest.' },
            { id: 'p15-e32', name: 'Plank Jacks', sets: 4, reps: 1, restSeconds: 30, muscleGroup: 'cardio', isCardio: true, cardioDurationSeconds: 30, notes: 'HIIT finisher.' },
          ] },
          { label: 'Full-Body HIIT Finisher', isRest: false, exercises: [
            { id: 'p15-e8', name: 'Burpee', sets: 4, reps: 1, restSeconds: 15, muscleGroup: 'full-body', isCardio: true, cardioDurationSeconds: 30, notes: 'Tabata-style — 4 rounds of the whole circuit.' },
            { id: 'p15-e31', name: 'Jump Squat', sets: 4, reps: 1, restSeconds: 15, muscleGroup: 'legs', isCardio: true, cardioDurationSeconds: 30 },
            { id: 'p15-e1', name: 'Push-Up', sets: 4, reps: 1, restSeconds: 15, muscleGroup: 'chest', isCardio: true, cardioDurationSeconds: 30 },
            { id: 'p15-e10', name: 'Mountain Climbers', sets: 4, reps: 1, restSeconds: 90, muscleGroup: 'core', isCardio: true, cardioDurationSeconds: 30 },
            { id: 'p15-e33', name: 'Weighted Plank', sets: 3, reps: '45s', restSeconds: 45, muscleGroup: 'core' },
          ] },
          { label: 'Sprints + Core', isRest: false, exercises: [
            { id: 'p15-e34', name: 'Sprint Intervals', sets: 10, reps: 1, restSeconds: 60, muscleGroup: 'cardio', isCardio: true, cardioDurationSeconds: 30, notes: 'All-out for 30 seconds each interval.' },
            { id: 'p15-e33', name: 'Weighted Plank', sets: 3, reps: '60s', restSeconds: 45, muscleGroup: 'core' },
            { id: 'p15-e15', name: 'Side Plank', sets: 3, reps: '45s', restSeconds: 45, muscleGroup: 'core' },
          ] },
          rest(),
        ],
      },
    ],
  },
  // ── P16: Alpha Bulk — 90-Day Muscle Mass Protocol ─────────────────────
  // Adapted from a user-supplied hypertrophy doc built around a specific,
  // deliberate philosophy: LOW volume, HIGH intensity, only 3 full-body-
  // split sessions a week — designed for someone also training combat
  // sports 2x/week and needing real recovery capacity left over. Every
  // phase below preserves that identity rather than defaulting to the
  // generic "add more sets each phase" progression model — the source
  // material is explicit that piling on volume is the wrong lever here.
  // Progression instead comes from proximity to true failure, exercise
  // selection (more unilateral/technical work as phases advance), and one
  // intensity technique (a single drop set) introduced only in Phase 3 —
  // never from ballooning total sets, which would undermine the whole
  // point of the program.
  {
    id: 'p16',
    name: 'Alpha Bulk: 90-Day Muscle Mass Protocol',
    description: 'A 90-day, 3-phase hypertrophy program built for maximum muscle growth from minimum time in the gym — 3 full-body-split sessions a week, deliberately low volume, so you still have the recovery capacity for martial arts or combat sports training at least twice weekly.\n\nThe method: mechanical tension — not endless sets — is what actually drives growth. Research on the "stimulating reps" model shows only the last ~5 reps before failure meaningfully trigger hypertrophy, which is why every set here is short, close to true failure, and performed at a strict 3-0-3-0 tempo (3 seconds down, no pause, 3 seconds up, no pause). At 8 reps that\'s ~48 seconds of time under tension per set — right in the 40-60 second window where muscle growth is maximized. Fewer, harder sets beat more, easier ones, and they leave far less fatigue to dig out of before your next combat session.\n\nPhase 1 (Weeks 1-4): Foundation. Learn the tempo, build the mind-muscle connection, establish your working weights.\n\nPhase 2 (Weeks 5-7): Escalation. New exercise selection with more single-arm/unilateral work, same low volume, pushed closer to true failure on every set.\n\nWeek 8: Deload. Same movement patterns, roughly half the effort — this is what makes Phase 3 sustainable instead of a burnout risk. Don\'t skip it.\n\nPhase 3 (Weeks 9-13): Peak Intensity. Train the last set of key lifts to true failure, with one drop set worked in on the hardest day — still only 3 sessions a week, still room for your combat training.\n\nForm notes: engage the target muscle before you move, keep tension constant through the whole rep, and never hold your breath through a slow rep — instead take several short, controlled "puff" inhales and exhales through each rep (Lamaze-style breathing), which keeps you stable and prevents you from leaning on momentum as you fatigue. Rest 2-3 minutes between compound lifts (squats, presses, rows, deadlifts), 1.5-2 minutes between isolation work — recovery between sets is what keeps every rep high-quality, not wasted time.',
    level: 'intermediate',
    goal: 'hypertrophy',
    weeks: 13,
    daysPerWeek: 3,
    isPublic: true,
    isPremium: true,
    createdBy: 'system',
    exercises: [
      { id: 'p16-e1', name: 'Slight Incline Smith Press', sets: 2, reps: 8, restSeconds: 150, muscleGroup: 'chest', notes: '3-0-3-0 tempo. Engage the chest before you unrack — last 2-3 reps should be genuinely hard.' },
      { id: 'p16-e2', name: 'Squat (Free Weight or Smith)', sets: 2, reps: 10, restSeconds: 150, muscleGroup: 'legs', notes: 'Chest up, knees tracking over toes. 3-0-3-0 tempo — no bouncing at the bottom.' },
      { id: 'p16-e3', name: 'Lat Pulldown', sets: 2, reps: 8, restSeconds: 120, muscleGroup: 'back', notes: 'Pull to the chest, squeeze the lats at the bottom, control the return.' },
      { id: 'p16-e4', name: 'Seated Machine Shoulder Press', sets: 2, reps: 8, restSeconds: 150, muscleGroup: 'shoulders', notes: 'Core tight, avoid locking out the elbows at the top.' },
      { id: 'p16-e5', name: 'Triceps Rope Pushdowns', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'arms', notes: 'Elbows stay pinned to your sides the whole set.' },
      { id: 'p16-e6', name: 'Lying Hamstring Curl', sets: 2, reps: 10, restSeconds: 120, muscleGroup: 'legs', notes: 'Squeeze the hamstrings hard at the top, lower under full control.' },
      { id: 'p16-e7', name: 'Dual Dumbbell Row', sets: 2, reps: 8, restSeconds: 120, muscleGroup: 'back', notes: 'Pull to the waist, lead with the elbow, keep the back flat.' },
      { id: 'p16-e8', name: 'Seated Dumbbell Curls (One Arm at a Time)', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'arms', notes: 'Full stretch at the bottom, hard squeeze at the top.' },
      { id: 'p16-e9', name: 'Seated Calf Raise', sets: 3, reps: 12, restSeconds: 60, muscleGroup: 'legs' },
      { id: 'p16-e10', name: 'Abs — Exercise of Choice', sets: 3, reps: 15, restSeconds: 45, muscleGroup: 'core' },
    ],
    // phases[0]'s full 7-day schedule doubles as the top-level `schedule`
    // fallback for any older code path that reads program.schedule
    // directly instead of going through phases — same reasoning as P15.
    schedule: [
      { label: 'Chest, Shoulders, Triceps, Abs', isRest: false, exercises: [
        { id: 'p16-e1', name: 'Slight Incline Smith Press', sets: 2, reps: 8, restSeconds: 150, muscleGroup: 'chest', notes: '3-0-3-0 tempo (3s down, 3s up, no pauses). Engage the chest before you unrack.' },
        { id: 'p16-e11', name: 'Dips (Chest Focus)', sets: 2, reps: 8, restSeconds: 150, muscleGroup: 'chest', notes: 'Lean forward to bias the chest. Elbows to ~90°, don\'t lock out at the top.' },
        { id: 'p16-e12', name: 'Standing Dumbbell Lateral Raises', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'shoulders', notes: 'Raise to shoulder height, slight bend in the elbow, no swinging.' },
        { id: 'p16-e4', name: 'Seated Machine Shoulder Press', sets: 2, reps: 8, restSeconds: 150, muscleGroup: 'shoulders', notes: 'Core tight, avoid locking out at the top.' },
        { id: 'p16-e13', name: 'Lying Dumbbell Triceps Extensions', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'arms', notes: 'Lower behind the head under control, extend back to full lockout.' },
        { id: 'p16-e5', name: 'Triceps Rope Pushdowns', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'arms', notes: 'Elbows pinned to your sides the whole set.' },
        { id: 'p16-e10', name: 'Abs — Exercise of Choice', sets: 3, reps: 15, restSeconds: 45, muscleGroup: 'core' },
      ] },
      rest(),
      { label: 'Legs (Quads, Hamstrings, Glutes, Calves)', isRest: false, exercises: [
        { id: 'p16-e6', name: 'Lying Hamstring Curl', sets: 2, reps: 10, restSeconds: 120, muscleGroup: 'legs', notes: 'Squeeze at the top, lower under full control.' },
        { id: 'p16-e2', name: 'Squat (Free Weight or Smith)', sets: 2, reps: 10, restSeconds: 150, muscleGroup: 'legs', notes: 'Chest up, knees tracking over toes, no bouncing at the bottom.' },
        { id: 'p16-e14', name: 'Leg Extension', sets: 2, reps: 10, restSeconds: 90, muscleGroup: 'legs', notes: 'Pause and squeeze the quads at the top.' },
        { id: 'p16-e15', name: 'Dumbbell Stiff-Leg Deadlift', sets: 2, reps: 10, restSeconds: 120, muscleGroup: 'legs', notes: 'Hinge at the hips, slight knee bend, lower until you feel the hamstring stretch.' },
        { id: 'p16-e16', name: 'Abductor Machine', sets: 2, reps: 10, restSeconds: 90, muscleGroup: 'legs' },
        { id: 'p16-e9', name: 'Seated Calf Raise', sets: 3, reps: 12, restSeconds: 60, muscleGroup: 'legs' },
        { id: 'p16-e10', name: 'Abs — Exercise of Choice', sets: 3, reps: 15, restSeconds: 45, muscleGroup: 'core' },
      ] },
      rest(),
      { label: 'Back, Biceps, Rear Delts, Abs', isRest: false, exercises: [
        { id: 'p16-e3', name: 'Lat Pulldown', sets: 2, reps: 8, restSeconds: 120, muscleGroup: 'back', notes: 'Pull to the chest, squeeze the lats, control the return.' },
        { id: 'p16-e7', name: 'Dual Dumbbell Row', sets: 2, reps: 8, restSeconds: 120, muscleGroup: 'back', notes: 'Pull to the waist, lead with the elbow, keep the back flat.' },
        { id: 'p16-e17', name: 'Mid-Back Row Machine', sets: 2, reps: 8, restSeconds: 120, muscleGroup: 'back' },
        { id: 'p16-e18', name: 'Reverse Pec Deck (Rear Delts)', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'shoulders', notes: 'Squeeze the rear delts, slight bend in the elbows throughout.' },
        { id: 'p16-e8', name: 'Seated Dumbbell Curls (One Arm at a Time)', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'arms', notes: 'Full stretch at the bottom, hard squeeze at the top.' },
        { id: 'p16-e19', name: 'Hammer Dumbbell Curls', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'arms' },
        { id: 'p16-e10', name: 'Abs — Exercise of Choice', sets: 3, reps: 15, restSeconds: 45, muscleGroup: 'core' },
      ] },
      rest(),
      rest(),
    ],
    phases: [
      {
        id: 'p16-ph1',
        label: 'Phase 1: Foundation',
        startWeek: 1,
        endWeek: 4,
        schedule: [
          { label: 'Chest, Shoulders, Triceps, Abs', isRest: false, exercises: [
            { id: 'p16-e1', name: 'Slight Incline Smith Press', sets: 2, reps: 8, restSeconds: 150, muscleGroup: 'chest', notes: '3-0-3-0 tempo (3s down, 3s up, no pauses). Engage the chest before you unrack.' },
            { id: 'p16-e11', name: 'Dips (Chest Focus)', sets: 2, reps: 8, restSeconds: 150, muscleGroup: 'chest', notes: 'Lean forward to bias the chest. Elbows to ~90°, don\'t lock out at the top.' },
            { id: 'p16-e12', name: 'Standing Dumbbell Lateral Raises', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'shoulders', notes: 'Raise to shoulder height, slight bend in the elbow, no swinging.' },
            { id: 'p16-e4', name: 'Seated Machine Shoulder Press', sets: 2, reps: 8, restSeconds: 150, muscleGroup: 'shoulders', notes: 'Core tight, avoid locking out at the top.' },
            { id: 'p16-e13', name: 'Lying Dumbbell Triceps Extensions', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'arms', notes: 'Lower behind the head under control, extend back to full lockout.' },
            { id: 'p16-e5', name: 'Triceps Rope Pushdowns', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'arms', notes: 'Elbows pinned to your sides the whole set.' },
            { id: 'p16-e10', name: 'Abs — Exercise of Choice', sets: 3, reps: 15, restSeconds: 45, muscleGroup: 'core' },
          ] },
          rest(),
          { label: 'Legs (Quads, Hamstrings, Glutes, Calves)', isRest: false, exercises: [
            { id: 'p16-e6', name: 'Lying Hamstring Curl', sets: 2, reps: 10, restSeconds: 120, muscleGroup: 'legs', notes: 'Squeeze at the top, lower under full control.' },
            { id: 'p16-e2', name: 'Squat (Free Weight or Smith)', sets: 2, reps: 10, restSeconds: 150, muscleGroup: 'legs', notes: 'Chest up, knees tracking over toes, no bouncing at the bottom.' },
            { id: 'p16-e14', name: 'Leg Extension', sets: 2, reps: 10, restSeconds: 90, muscleGroup: 'legs', notes: 'Pause and squeeze the quads at the top.' },
            { id: 'p16-e15', name: 'Dumbbell Stiff-Leg Deadlift', sets: 2, reps: 10, restSeconds: 120, muscleGroup: 'legs', notes: 'Hinge at the hips, slight knee bend, lower until you feel the hamstring stretch.' },
            { id: 'p16-e16', name: 'Abductor Machine', sets: 2, reps: 10, restSeconds: 90, muscleGroup: 'legs' },
            { id: 'p16-e9', name: 'Seated Calf Raise', sets: 3, reps: 12, restSeconds: 60, muscleGroup: 'legs' },
            { id: 'p16-e10', name: 'Abs — Exercise of Choice', sets: 3, reps: 15, restSeconds: 45, muscleGroup: 'core' },
          ] },
          rest(),
          { label: 'Back, Biceps, Rear Delts, Abs', isRest: false, exercises: [
            { id: 'p16-e3', name: 'Lat Pulldown', sets: 2, reps: 8, restSeconds: 120, muscleGroup: 'back', notes: 'Pull to the chest, squeeze the lats, control the return.' },
            { id: 'p16-e7', name: 'Dual Dumbbell Row', sets: 2, reps: 8, restSeconds: 120, muscleGroup: 'back', notes: 'Pull to the waist, lead with the elbow, keep the back flat.' },
            { id: 'p16-e17', name: 'Mid-Back Row Machine', sets: 2, reps: 8, restSeconds: 120, muscleGroup: 'back' },
            { id: 'p16-e18', name: 'Reverse Pec Deck (Rear Delts)', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'shoulders', notes: 'Squeeze the rear delts, slight bend in the elbows throughout.' },
            { id: 'p16-e8', name: 'Seated Dumbbell Curls (One Arm at a Time)', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'arms', notes: 'Full stretch at the bottom, hard squeeze at the top.' },
            { id: 'p16-e19', name: 'Hammer Dumbbell Curls', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'arms' },
            { id: 'p16-e10', name: 'Abs — Exercise of Choice', sets: 3, reps: 15, restSeconds: 45, muscleGroup: 'core' },
          ] },
          rest(),
          rest(),
        ],
      },
      {
        id: 'p16-ph2',
        label: 'Phase 2: Escalation',
        startWeek: 5,
        endWeek: 7,
        schedule: [
          { label: 'Chest, Shoulders, Triceps, Abs', isRest: false, exercises: [
            { id: 'p16-e42', name: 'Chest Machine Press', sets: 2, reps: 8, restSeconds: 150, muscleGroup: 'chest', notes: 'Adjust the seat so the handles align with mid-chest. Same tempo, heavier load than Phase 1 — the last 2 reps should be genuinely hard.' },
            { id: 'p16-e43', name: 'Cable Flyes', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'chest', notes: 'Pulleys at chest height, slight bend in the elbows, bring hands together in an arc.' },
            { id: 'p16-e44', name: 'Smith Shoulder Press', sets: 2, reps: 8, restSeconds: 150, muscleGroup: 'shoulders' },
            { id: 'p16-e45', name: 'JM Press', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'arms', notes: 'Elbows stay close as you lower the bar toward your upper chest.' },
            { id: 'p16-e46', name: 'Single Arm Cable Lateral Raises', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'shoulders', notes: 'Unilateral — constant tension on the delt, avoid leaning to the side.' },
            { id: 'p16-e23', name: 'Single-Arm Cable Triceps Extensions', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'arms', notes: 'Unilateral — focus on full extension each rep.' },
            { id: 'p16-e10', name: 'Abs — Exercise of Choice', sets: 3, reps: 15, restSeconds: 45, muscleGroup: 'core' },
          ] },
          rest(),
          { label: 'Legs (Quads, Hamstrings, Glutes, Calves)', isRest: false, exercises: [
            { id: 'p16-e24', name: 'Seated Hamstring Curl', sets: 2, reps: 10, restSeconds: 120, muscleGroup: 'legs' },
            { id: 'p16-e41', name: 'Leg Press', sets: 2, reps: 10, restSeconds: 150, muscleGroup: 'legs' },
            { id: 'p16-e47', name: 'Split Squats', sets: 2, reps: 10, restSeconds: 120, muscleGroup: 'legs', notes: '10 reps per leg — unilateral work builds stability the bilateral lifts can\'t.' },
            { id: 'p16-e14', name: 'Leg Extension', sets: 2, reps: 10, restSeconds: 90, muscleGroup: 'legs' },
            { id: 'p16-e26', name: 'Standing Calf Raises', sets: 2, reps: 12, restSeconds: 60, muscleGroup: 'legs' },
            { id: 'p16-e48', name: 'Toe Press on Leg Press Machine', sets: 2, reps: 12, restSeconds: 60, muscleGroup: 'legs' },
            { id: 'p16-e10', name: 'Abs — Exercise of Choice', sets: 3, reps: 15, restSeconds: 45, muscleGroup: 'core' },
          ] },
          rest(),
          { label: 'Back, Biceps, Rear Delts, Abs', isRest: false, exercises: [
            { id: 'p16-e49', name: 'Wide-Grip Lat Pulldown', sets: 2, reps: 8, restSeconds: 120, muscleGroup: 'back' },
            { id: 'p16-e50', name: 'Romanian Deadlift', sets: 2, reps: 8, restSeconds: 150, muscleGroup: 'legs', notes: 'Knees slightly bent, hinge at the hips, engage glutes and hamstrings to stand.' },
            { id: 'p16-e51', name: 'Seated Cable Row', sets: 2, reps: 8, restSeconds: 120, muscleGroup: 'back', notes: 'Knees slightly bent, pull to the torso, squeeze the shoulder blades together.' },
            { id: 'p16-e52', name: 'High Cable Rear Delt Flyes', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'shoulders', notes: 'Pulleys at head height, pull arms outward in a cross, slight bend in the elbows.' },
            { id: 'p16-e53', name: 'Barbell Bicep Curls', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'arms' },
            { id: 'p16-e19', name: 'Hammer Dumbbell Curls', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'arms' },
            { id: 'p16-e10', name: 'Abs — Exercise of Choice', sets: 3, reps: 15, restSeconds: 45, muscleGroup: 'core' },
          ] },
          rest(),
          rest(),
        ],
      },
      // Deload — same movement patterns as Phase 1, roughly half the
      // effort. Going straight from Phase 2 into training the last set of
      // every lift to true failure (Phase 3) without a break is a real
      // burnout/injury risk, especially for someone also training combat
      // sports on top of this. Same logic as P15's deload week.
      {
        id: 'p16-deload',
        label: 'Deload / Recovery Week',
        startWeek: 8,
        endWeek: 8,
        schedule: [
          { label: 'Light Upper Body', isRest: false, exercises: [
            { id: 'p16-e1', name: 'Slight Incline Smith Press', sets: 1, reps: 10, restSeconds: 120, muscleGroup: 'chest', notes: 'Deload week — lighter weight, focus purely on tempo and form.' },
            { id: 'p16-e4', name: 'Seated Machine Shoulder Press', sets: 1, reps: 10, restSeconds: 120, muscleGroup: 'shoulders' },
            { id: 'p16-e5', name: 'Triceps Rope Pushdowns', sets: 1, reps: 10, restSeconds: 60, muscleGroup: 'arms' },
            { id: 'p16-e10', name: 'Abs — Exercise of Choice', sets: 2, reps: 12, restSeconds: 45, muscleGroup: 'core' },
          ] },
          rest(),
          { label: 'Light Legs', isRest: false, exercises: [
            { id: 'p16-e2', name: 'Squat (Free Weight or Smith)', sets: 1, reps: 10, restSeconds: 120, muscleGroup: 'legs', notes: 'Deload week — lighter weight, focus purely on tempo and form.' },
            { id: 'p16-e14', name: 'Leg Extension', sets: 1, reps: 10, restSeconds: 60, muscleGroup: 'legs' },
            { id: 'p16-e9', name: 'Seated Calf Raise', sets: 2, reps: 12, restSeconds: 45, muscleGroup: 'legs' },
            { id: 'p16-e10', name: 'Abs — Exercise of Choice', sets: 2, reps: 12, restSeconds: 45, muscleGroup: 'core' },
          ] },
          rest(),
          { label: 'Light Back & Arms', isRest: false, exercises: [
            { id: 'p16-e3', name: 'Lat Pulldown', sets: 1, reps: 10, restSeconds: 120, muscleGroup: 'back', notes: 'Deload week — lighter weight, focus purely on tempo and form.' },
            { id: 'p16-e8', name: 'Seated Dumbbell Curls (One Arm at a Time)', sets: 1, reps: 10, restSeconds: 60, muscleGroup: 'arms' },
            { id: 'p16-e10', name: 'Abs — Exercise of Choice', sets: 2, reps: 12, restSeconds: 45, muscleGroup: 'core' },
          ] },
          rest(),
          rest(),
        ],
      },
      {
        id: 'p16-ph3',
        label: 'Phase 3: Peak Intensity',
        startWeek: 9,
        endWeek: 13,
        schedule: [
          { label: 'Chest, Shoulders, Triceps, Abs', isRest: false, exercises: [
            { id: 'p16-e32', name: 'Barbell Bench Press', sets: 2, reps: 8, restSeconds: 180, muscleGroup: 'chest', notes: 'Take the last set to true failure — the last 2-3 reps should feel genuinely maximal.' },
            { id: 'p16-e4', name: 'Seated Machine Shoulder Press', sets: 2, reps: 8, restSeconds: 150, muscleGroup: 'shoulders' },
            { id: 'p16-e33', name: 'Incline Dumbbell Flyes', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'chest', notes: 'Slight bend in the elbows, full stretch at the bottom.' },
            { id: 'p16-e34', name: 'Cable Lateral Raises', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'shoulders' },
            { id: 'p16-e35', name: 'Overhead Triceps Extension', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'arms' },
            { id: 'p16-e36', name: 'Triceps Dips', sets: 2, reps: 8, restSeconds: 120, muscleGroup: 'arms', notes: 'Final set: drop set — on failure, reduce assistance/weight and continue to a second failure point.' },
            { id: 'p16-e10', name: 'Abs — Exercise of Choice', sets: 3, reps: 15, restSeconds: 45, muscleGroup: 'core' },
          ] },
          rest(),
          { label: 'Legs (Quads, Hamstrings, Glutes, Calves)', isRest: false, exercises: [
            { id: 'p16-e37', name: 'Front Squat', sets: 2, reps: 10, restSeconds: 180, muscleGroup: 'legs', notes: 'The hardest lift of the week — prioritize depth and control over the weight on the bar.' },
            { id: 'p16-e38', name: 'Walking Lunges', sets: 2, reps: 10, restSeconds: 120, muscleGroup: 'legs', notes: '10 reps per leg.' },
            { id: 'p16-e39', name: 'Bulgarian Split Squat', sets: 2, reps: 10, restSeconds: 120, muscleGroup: 'legs', notes: '10 reps per leg — back knee nearly touches the ground.' },
            { id: 'p16-e40', name: 'Seated Leg Curl', sets: 2, reps: 10, restSeconds: 90, muscleGroup: 'legs' },
            { id: 'p16-e41', name: 'Leg Press', sets: 2, reps: 10, restSeconds: 120, muscleGroup: 'legs' },
            { id: 'p16-e26', name: 'Standing Calf Raises', sets: 3, reps: 12, restSeconds: 60, muscleGroup: 'legs' },
            { id: 'p16-e10', name: 'Abs — Exercise of Choice', sets: 3, reps: 15, restSeconds: 45, muscleGroup: 'core' },
          ] },
          rest(),
          { label: 'Back, Biceps, Rear Delts, Abs', isRest: false, exercises: [
            { id: 'p16-e27', name: 'Pull-Ups (Assisted if needed)', sets: 2, reps: 8, restSeconds: 150, muscleGroup: 'back', notes: 'Take the last set as close to failure as clean form allows.' },
            { id: 'p16-e28', name: 'One-Arm Dumbbell Row', sets: 2, reps: 8, restSeconds: 120, muscleGroup: 'back' },
            { id: 'p16-e29', name: 'T-Bar Row', sets: 2, reps: 8, restSeconds: 120, muscleGroup: 'back' },
            { id: 'p16-e18', name: 'Reverse Pec Deck (Rear Delts)', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'shoulders' },
            { id: 'p16-e30', name: 'EZ Bar Preacher Curls', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'arms' },
            { id: 'p16-e31', name: 'Concentration Curls', sets: 2, reps: 8, restSeconds: 90, muscleGroup: 'arms', notes: 'Final set: push to true failure — slow and controlled, no swinging even as it gets hard.' },
            { id: 'p16-e10', name: 'Abs — Exercise of Choice', sets: 3, reps: 15, restSeconds: 45, muscleGroup: 'core' },
          ] },
          rest(),
          rest(),
        ],
      },
    ],
  },

  // ── P17: Cali 6 — Level Warrior Calisthenics Program ──────────────────
  // Adapted from a user-supplied 6-level bodyweight program. Structure
  // preserved exactly as written (Push/Legs/Pull split repeated twice a
  // week, Sunday off, 40s rest between sets, tempo-driven reps instead of
  // just chasing rep counts) — each level mapped to 2 weeks so there's
  // real time to adapt before the next jump in volume/difficulty, rather
  // than the source's fully self-paced "when you're ready" progression,
  // which doesn't fit a calendar-based program engine. All exercises stay
  // strictly bodyweight, matching the source material's intent.
  {
    id: 'p17',
    name: 'Cali 6: Level Warrior Calisthenics Program',
    description: 'A 12-week, 6-level bodyweight-only program — zero equipment required beyond a pull-up bar (or a sturdy door frame / tree branch / playground bar). Ancient Greek warriors trained this way; gymnasts still build the most aesthetic, injury-resistant physiques on earth doing nothing but calisthenics.\n\nThe split repeats twice a week: Push (chest/triceps/abs) on Monday & Thursday, Legs (thighs/calves/glutes) on Tuesday & Friday, Pull (back/biceps/abs) on Wednesday & Saturday, Sunday off. Six training days a week, every week.\n\nTime under tension is the whole game here — most people spend 20-25 seconds per set and wonder why bodyweight training "doesn\'t build muscle." This program uses a controlled tempo (4-1-2-0 or 3-1-2-0: seconds down / pause at the bottom / seconds up / pause at the top) to keep every set in the 40-80 second range that actually drives growth. Breathe in on the way down, breathe out on the way up — never hold your breath.\n\nLevel 1-2 (Weeks 1-4): Foundation. Learn the tempo, build baseline strength in the six basic patterns.\nLevel 3 (Weeks 5-6): Volume increases, tempo tightens to 3-1-2-0.\nLevel 4-5 (Weeks 7-10): Skill work begins — one-hand push-ups, pistol squats, L-sits, jumping variations. This is where real strength-to-weight-ratio gains show up.\nLevel 6 (Weeks 11-12): Peak difficulty across every movement — if you can complete this level clean, you\'re stronger relative to your bodyweight than most people who\'ve spent years under a barbell.\n\nNo pull-up bar at home? Substitute Pull-Ups/Chin-Ups with inverted rows under a sturdy table, or find a playground/park bar — don\'t skip the pulling work, it\'s half the program. Rest exactly 40 seconds between every set, every level — that\'s deliberate, not a typo; short rest keeps the metabolic demand high while the tempo keeps the tension high.',
    level: 'beginner',
    goal: 'general',
    weeks: 12,
    daysPerWeek: 6,
    isPublic: true,
    isPremium: true,
    createdBy: 'system',
    exercises: [
      { id: 'p17-e1', name: 'Push Ups', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'chest', notes: '4-1-2-0 tempo: 4s down, 1s pause at the bottom (chest open), 2s up, no pause at the top.' },
      { id: 'p17-e2', name: 'Dips', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'arms', notes: 'No dip bars? Use parallel chairs or a sturdy countertop edge.' },
      { id: 'p17-e3', name: 'Leg Raises', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'core' },
      { id: 'p17-e4', name: 'Plank', sets: 3, reps: '40s', restSeconds: 40, muscleGroup: 'core' },
      { id: 'p17-e5', name: 'Lunges', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'legs' },
      { id: 'p17-e6', name: 'Squats', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'legs' },
      { id: 'p17-e7', name: 'Lateral Lunges', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'legs' },
      { id: 'p17-e8', name: 'Calf Raises', sets: 3, reps: '10-12', restSeconds: 40, muscleGroup: 'legs' },
      { id: 'p17-e9', name: 'Pull Ups', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'back', notes: 'No bar? Substitute inverted rows under a sturdy table.' },
      { id: 'p17-e10', name: 'Chin Ups', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'back' },
      { id: 'p17-e11', name: 'Scissors', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'core' },
      { id: 'p17-e12', name: 'Jackknife', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'core' },
    ],
    // phases[0]'s full 7-day schedule doubles as the top-level `schedule`
    // fallback for any older code path that reads program.schedule
    // directly instead of going through phases — same reasoning as P15/P16.
    schedule: [
      { label: 'Push — Chest, Triceps, Abs', isRest: false, exercises: [
        { id: 'p17-e1', name: 'Push Ups', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'chest', notes: '4-1-2-0 tempo: 4s down, 1s pause at the bottom, 2s up, no pause at the top.' },
        { id: 'p17-e2', name: 'Dips', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'arms', notes: 'No dip bars? Use parallel chairs or a sturdy countertop edge.' },
        { id: 'p17-e3', name: 'Leg Raises', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'core' },
        { id: 'p17-e4', name: 'Plank', sets: 3, reps: '40s', restSeconds: 40, muscleGroup: 'core' },
      ] },
      { label: 'Legs — Thighs, Calves, Glutes', isRest: false, exercises: [
        { id: 'p17-e5', name: 'Lunges', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'legs' },
        { id: 'p17-e6', name: 'Squats', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'legs' },
        { id: 'p17-e7', name: 'Lateral Lunges', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'legs' },
        { id: 'p17-e8', name: 'Calf Raises', sets: 3, reps: '10-12', restSeconds: 40, muscleGroup: 'legs' },
      ] },
      { label: 'Pull — Back, Biceps, Abs', isRest: false, exercises: [
        { id: 'p17-e9', name: 'Pull Ups', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'back', notes: 'No bar? Substitute inverted rows under a sturdy table.' },
        { id: 'p17-e10', name: 'Chin Ups', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'back' },
        { id: 'p17-e11', name: 'Scissors', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'core' },
        { id: 'p17-e12', name: 'Jackknife', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'core' },
      ] },
      { label: 'Push — Chest, Triceps, Abs', isRest: false, exercises: [
        { id: 'p17-e1', name: 'Push Ups', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'chest', notes: '4-1-2-0 tempo throughout.' },
        { id: 'p17-e2', name: 'Dips', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'arms' },
        { id: 'p17-e3', name: 'Leg Raises', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'core' },
        { id: 'p17-e4', name: 'Plank', sets: 3, reps: '40s', restSeconds: 40, muscleGroup: 'core' },
      ] },
      { label: 'Legs — Thighs, Calves, Glutes', isRest: false, exercises: [
        { id: 'p17-e5', name: 'Lunges', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'legs' },
        { id: 'p17-e6', name: 'Squats', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'legs' },
        { id: 'p17-e7', name: 'Lateral Lunges', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'legs' },
        { id: 'p17-e8', name: 'Calf Raises', sets: 3, reps: '10-12', restSeconds: 40, muscleGroup: 'legs' },
      ] },
      { label: 'Pull — Back, Biceps, Abs', isRest: false, exercises: [
        { id: 'p17-e9', name: 'Pull Ups', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'back' },
        { id: 'p17-e10', name: 'Chin Ups', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'back' },
        { id: 'p17-e11', name: 'Scissors', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'core' },
        { id: 'p17-e12', name: 'Jackknife', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'core' },
      ] },
      rest(),
    ],
    phases: [
      {
        id: 'p17-lvl1',
        label: 'Level 1: Foundation',
        startWeek: 1,
        endWeek: 2,
        schedule: [
          { label: 'Push — Chest, Triceps, Abs', isRest: false, exercises: [
            { id: 'p17-e1', name: 'Push Ups', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'chest', notes: '4-1-2-0 tempo: 4s down, 1s pause at the bottom, 2s up, no pause at the top. Breathe in on the way down, out on the way up.' },
            { id: 'p17-e2', name: 'Dips', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'arms', notes: 'No dip bars? Use parallel chairs or a sturdy countertop edge.' },
            { id: 'p17-e3', name: 'Leg Raises', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e4', name: 'Plank', sets: 3, reps: '40s', restSeconds: 40, muscleGroup: 'core' },
          ] },
          { label: 'Legs — Thighs, Calves, Glutes', isRest: false, exercises: [
            { id: 'p17-e5', name: 'Lunges', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e6', name: 'Squats', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e7', name: 'Lateral Lunges', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e8', name: 'Calf Raises', sets: 3, reps: '10-12', restSeconds: 40, muscleGroup: 'legs' },
          ] },
          { label: 'Pull — Back, Biceps, Abs', isRest: false, exercises: [
            { id: 'p17-e9', name: 'Pull Ups', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'back', notes: 'No bar? Substitute inverted rows under a sturdy table.' },
            { id: 'p17-e10', name: 'Chin Ups', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'back' },
            { id: 'p17-e11', name: 'Scissors', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e12', name: 'Jackknife', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'core' },
          ] },
          { label: 'Push — Chest, Triceps, Abs', isRest: false, exercises: [
            { id: 'p17-e1', name: 'Push Ups', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'chest', notes: '4-1-2-0 tempo throughout.' },
            { id: 'p17-e2', name: 'Dips', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'arms' },
            { id: 'p17-e3', name: 'Leg Raises', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e4', name: 'Plank', sets: 3, reps: '40s', restSeconds: 40, muscleGroup: 'core' },
          ] },
          { label: 'Legs — Thighs, Calves, Glutes', isRest: false, exercises: [
            { id: 'p17-e5', name: 'Lunges', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e6', name: 'Squats', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e7', name: 'Lateral Lunges', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e8', name: 'Calf Raises', sets: 3, reps: '10-12', restSeconds: 40, muscleGroup: 'legs' },
          ] },
          { label: 'Pull — Back, Biceps, Abs', isRest: false, exercises: [
            { id: 'p17-e9', name: 'Pull Ups', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'back' },
            { id: 'p17-e10', name: 'Chin Ups', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'back' },
            { id: 'p17-e11', name: 'Scissors', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e12', name: 'Jackknife', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'core' },
          ] },
          rest(),
        ],
      },
      {
        id: 'p17-lvl2',
        label: 'Level 2: Building Volume',
        startWeek: 3,
        endWeek: 4,
        schedule: [
          { label: 'Push — Chest, Triceps, Abs', isRest: false, exercises: [
            { id: 'p17-e1', name: 'Push Ups', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'chest', notes: '4-1-2-0 tempo.' },
            { id: 'p17-e2', name: 'Dips', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'arms' },
            { id: 'p17-e3', name: 'Leg Raises', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e4', name: 'Plank', sets: 4, reps: '45s', restSeconds: 40, muscleGroup: 'core' },
          ] },
          { label: 'Legs — Thighs, Calves, Glutes', isRest: false, exercises: [
            { id: 'p17-e5', name: 'Lunges', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e6', name: 'Squats', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e7', name: 'Lateral Lunges', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e8', name: 'Calf Raises', sets: 4, reps: '12-14', restSeconds: 40, muscleGroup: 'legs' },
          ] },
          { label: 'Pull — Back, Biceps, Abs', isRest: false, exercises: [
            { id: 'p17-e9', name: 'Pull Ups', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'back' },
            { id: 'p17-e10', name: 'Chin Ups', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'back' },
            { id: 'p17-e11', name: 'Scissors', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e12', name: 'Jackknife', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'core' },
          ] },
          { label: 'Push — Chest, Triceps, Abs', isRest: false, exercises: [
            { id: 'p17-e1', name: 'Push Ups', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'chest' },
            { id: 'p17-e2', name: 'Dips', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'arms' },
            { id: 'p17-e3', name: 'Leg Raises', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e4', name: 'Plank', sets: 4, reps: '45s', restSeconds: 40, muscleGroup: 'core' },
          ] },
          { label: 'Legs — Thighs, Calves, Glutes', isRest: false, exercises: [
            { id: 'p17-e5', name: 'Lunges', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e6', name: 'Squats', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e7', name: 'Lateral Lunges', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e8', name: 'Calf Raises', sets: 4, reps: '12-14', restSeconds: 40, muscleGroup: 'legs' },
          ] },
          { label: 'Pull — Back, Biceps, Abs', isRest: false, exercises: [
            { id: 'p17-e9', name: 'Pull Ups', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'back' },
            { id: 'p17-e10', name: 'Chin Ups', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'back' },
            { id: 'p17-e11', name: 'Scissors', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e12', name: 'Jackknife', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'core' },
          ] },
          rest(),
        ],
      },
      {
        id: 'p17-lvl3',
        label: 'Level 3: Tempo Tightens',
        startWeek: 5,
        endWeek: 6,
        schedule: [
          { label: 'Push — Chest, Triceps, Abs', isRest: false, exercises: [
            { id: 'p17-e1', name: 'Push Ups', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'chest', notes: '3-1-2-0 tempo from here on — one second less on the eccentric, form has to be earned.' },
            { id: 'p17-e2', name: 'Dips', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'arms' },
            { id: 'p17-e3', name: 'Leg Raises', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e4', name: 'Plank', sets: 5, reps: '50s', restSeconds: 40, muscleGroup: 'core' },
          ] },
          { label: 'Legs — Thighs, Calves, Glutes', isRest: false, exercises: [
            { id: 'p17-e5', name: 'Lunges', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e6', name: 'Squats', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e7', name: 'Lateral Lunges', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e8', name: 'Calf Raises', sets: 5, reps: '14-16', restSeconds: 40, muscleGroup: 'legs' },
          ] },
          { label: 'Pull — Back, Biceps, Abs', isRest: false, exercises: [
            { id: 'p17-e9', name: 'Pull Ups', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'back' },
            { id: 'p17-e10', name: 'Chin Ups', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'back' },
            { id: 'p17-e11', name: 'Scissors', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e12', name: 'Jackknife', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'core' },
          ] },
          { label: 'Push — Chest, Triceps, Abs', isRest: false, exercises: [
            { id: 'p17-e1', name: 'Push Ups', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'chest', notes: '3-1-2-0 tempo.' },
            { id: 'p17-e2', name: 'Dips', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'arms' },
            { id: 'p17-e3', name: 'Leg Raises', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e4', name: 'Plank', sets: 5, reps: '50s', restSeconds: 40, muscleGroup: 'core' },
          ] },
          { label: 'Legs — Thighs, Calves, Glutes', isRest: false, exercises: [
            { id: 'p17-e5', name: 'Lunges', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e6', name: 'Squats', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e7', name: 'Lateral Lunges', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e8', name: 'Calf Raises', sets: 5, reps: '14-16', restSeconds: 40, muscleGroup: 'legs' },
          ] },
          { label: 'Pull — Back, Biceps, Abs', isRest: false, exercises: [
            { id: 'p17-e9', name: 'Pull Ups', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'back' },
            { id: 'p17-e10', name: 'Chin Ups', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'back' },
            { id: 'p17-e11', name: 'Scissors', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e12', name: 'Jackknife', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'core' },
          ] },
          rest(),
        ],
      },
      {
        id: 'p17-lvl4',
        label: 'Level 4: Skill Work Begins',
        startWeek: 7,
        endWeek: 8,
        schedule: [
          { label: 'Push — Chest, Triceps, Abs', isRest: false, exercises: [
            { id: 'p17-e13', name: 'One-Hand Push Ups', sets: 3, reps: '4-6', restSeconds: 40, muscleGroup: 'chest', notes: 'Feet wide for a stable base. Not there yet? Do a slow archer push-up as a lead-up.' },
            { id: 'p17-e14', name: 'Diamond Push Ups', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'arms', notes: 'Hands together under the chest, elbows tucked — heavy triceps bias.' },
            { id: 'p17-e15', name: 'L Sit', sets: 3, reps: '10s', restSeconds: 40, muscleGroup: 'core', notes: 'On parallettes, a bar, or the floor with hands beside your hips.' },
            { id: 'p17-e4', name: 'Plank', sets: 3, reps: '55s', restSeconds: 40, muscleGroup: 'core' },
          ] },
          { label: 'Legs — Thighs, Calves, Glutes', isRest: false, exercises: [
            { id: 'p17-e16', name: 'Jumping Lunges', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'legs', notes: 'Explosive switch mid-air, land soft.' },
            { id: 'p17-e17', name: 'Jumping Squats', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e18', name: 'Pistol Squats', sets: 3, reps: '4-6', restSeconds: 40, muscleGroup: 'legs', notes: 'Hold a doorframe or rail for balance if needed — the range matters more than being unassisted.' },
            { id: 'p17-e19', name: 'Sissy Squats', sets: 3, reps: '4-6', restSeconds: 40, muscleGroup: 'legs', notes: 'Hold something stable, drop the hips straight down, knees traveling forward.' },
          ] },
          { label: 'Pull — Back, Biceps, Abs', isRest: false, exercises: [
            { id: 'p17-e9', name: 'Pull Ups', sets: 3, reps: '12-14', restSeconds: 40, muscleGroup: 'back' },
            { id: 'p17-e10', name: 'Chin Ups', sets: 3, reps: '12-14', restSeconds: 40, muscleGroup: 'back' },
            { id: 'p17-e20', name: 'Sit Ups', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e21', name: 'Superman Plank', sets: 3, reps: '40s', restSeconds: 40, muscleGroup: 'core', notes: 'Face down, arms and legs extended and lifted — squeeze the whole posterior chain.' },
          ] },
          { label: 'Push — Chest, Triceps, Abs', isRest: false, exercises: [
            { id: 'p17-e13', name: 'One-Hand Push Ups', sets: 3, reps: '4-6', restSeconds: 40, muscleGroup: 'chest' },
            { id: 'p17-e14', name: 'Diamond Push Ups', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'arms' },
            { id: 'p17-e15', name: 'L Sit', sets: 3, reps: '10s', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e4', name: 'Plank', sets: 3, reps: '55s', restSeconds: 40, muscleGroup: 'core' },
          ] },
          { label: 'Legs — Thighs, Calves, Glutes', isRest: false, exercises: [
            { id: 'p17-e16', name: 'Jumping Lunges', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e17', name: 'Jumping Squats', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e18', name: 'Pistol Squats', sets: 3, reps: '4-6', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e19', name: 'Sissy Squats', sets: 3, reps: '4-6', restSeconds: 40, muscleGroup: 'legs' },
          ] },
          { label: 'Pull — Back, Biceps, Abs', isRest: false, exercises: [
            { id: 'p17-e9', name: 'Pull Ups', sets: 3, reps: '12-14', restSeconds: 40, muscleGroup: 'back' },
            { id: 'p17-e10', name: 'Chin Ups', sets: 3, reps: '12-14', restSeconds: 40, muscleGroup: 'back' },
            { id: 'p17-e20', name: 'Sit Ups', sets: 3, reps: '6-8', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e21', name: 'Superman Plank', sets: 3, reps: '40s', restSeconds: 40, muscleGroup: 'core' },
          ] },
          rest(),
        ],
      },
      {
        id: 'p17-lvl5',
        label: 'Level 5: Strength-to-Weight',
        startWeek: 9,
        endWeek: 10,
        schedule: [
          { label: 'Push — Chest, Triceps, Abs', isRest: false, exercises: [
            { id: 'p17-e13', name: 'One-Hand Push Ups', sets: 4, reps: '6-8', restSeconds: 40, muscleGroup: 'chest' },
            { id: 'p17-e14', name: 'Diamond Push Ups', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'arms' },
            { id: 'p17-e15', name: 'L Sit', sets: 4, reps: '15s', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e4', name: 'Plank', sets: 4, reps: '60s', restSeconds: 40, muscleGroup: 'core' },
          ] },
          { label: 'Legs — Thighs, Calves, Glutes', isRest: false, exercises: [
            { id: 'p17-e16', name: 'Jumping Lunges', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e17', name: 'Jumping Squats', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e18', name: 'Pistol Squats', sets: 4, reps: '6-8', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e19', name: 'Sissy Squats', sets: 4, reps: '6-8', restSeconds: 40, muscleGroup: 'legs' },
          ] },
          { label: 'Pull — Back, Biceps, Abs', isRest: false, exercises: [
            { id: 'p17-e9', name: 'Pull Ups', sets: 4, reps: '14-16', restSeconds: 40, muscleGroup: 'back' },
            { id: 'p17-e10', name: 'Chin Ups', sets: 4, reps: '14-16', restSeconds: 40, muscleGroup: 'back' },
            { id: 'p17-e20', name: 'Sit Ups', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e21', name: 'Superman Plank', sets: 4, reps: '45s', restSeconds: 40, muscleGroup: 'core' },
          ] },
          { label: 'Push — Chest, Triceps, Abs', isRest: false, exercises: [
            { id: 'p17-e13', name: 'One-Hand Push Ups', sets: 4, reps: '6-8', restSeconds: 40, muscleGroup: 'chest' },
            { id: 'p17-e14', name: 'Diamond Push Ups', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'arms' },
            { id: 'p17-e15', name: 'L Sit', sets: 4, reps: '15s', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e4', name: 'Plank', sets: 4, reps: '60s', restSeconds: 40, muscleGroup: 'core' },
          ] },
          { label: 'Legs — Thighs, Calves, Glutes', isRest: false, exercises: [
            { id: 'p17-e16', name: 'Jumping Lunges', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e17', name: 'Jumping Squats', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e18', name: 'Pistol Squats', sets: 4, reps: '6-8', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e19', name: 'Sissy Squats', sets: 4, reps: '6-8', restSeconds: 40, muscleGroup: 'legs' },
          ] },
          { label: 'Pull — Back, Biceps, Abs', isRest: false, exercises: [
            { id: 'p17-e9', name: 'Pull Ups', sets: 4, reps: '14-16', restSeconds: 40, muscleGroup: 'back' },
            { id: 'p17-e10', name: 'Chin Ups', sets: 4, reps: '14-16', restSeconds: 40, muscleGroup: 'back' },
            { id: 'p17-e20', name: 'Sit Ups', sets: 4, reps: '8-10', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e21', name: 'Superman Plank', sets: 4, reps: '45s', restSeconds: 40, muscleGroup: 'core' },
          ] },
          rest(),
        ],
      },
      {
        id: 'p17-lvl6',
        label: 'Level 6: Peak Warrior',
        startWeek: 11,
        endWeek: 12,
        schedule: [
          { label: 'Push — Chest, Triceps, Abs', isRest: false, exercises: [
            { id: 'p17-e13', name: 'One-Hand Push Ups', sets: 5, reps: '8-10', restSeconds: 40, muscleGroup: 'chest', notes: 'If you can do these clean for 5x8-10, you\'re pushing more relative strength than most lifters ever build.' },
            { id: 'p17-e14', name: 'Diamond Push Ups', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'arms' },
            { id: 'p17-e15', name: 'L Sit', sets: 5, reps: '20s', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e4', name: 'Plank', sets: 5, reps: '60s', restSeconds: 40, muscleGroup: 'core' },
          ] },
          { label: 'Legs — Thighs, Calves, Glutes', isRest: false, exercises: [
            { id: 'p17-e16', name: 'Jumping Lunges', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e17', name: 'Jumping Squats', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e18', name: 'Pistol Squats', sets: 5, reps: '8-10', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e19', name: 'Sissy Squats', sets: 5, reps: '8-10', restSeconds: 40, muscleGroup: 'legs' },
          ] },
          { label: 'Pull — Back, Biceps, Abs', isRest: false, exercises: [
            { id: 'p17-e9', name: 'Pull Ups', sets: 5, reps: '16-18', restSeconds: 40, muscleGroup: 'back' },
            { id: 'p17-e10', name: 'Chin Ups', sets: 5, reps: '16-18', restSeconds: 40, muscleGroup: 'back' },
            { id: 'p17-e20', name: 'Sit Ups', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e21', name: 'Superman Plank', sets: 5, reps: '50s', restSeconds: 40, muscleGroup: 'core' },
          ] },
          { label: 'Push — Chest, Triceps, Abs', isRest: false, exercises: [
            { id: 'p17-e13', name: 'One-Hand Push Ups', sets: 5, reps: '8-10', restSeconds: 40, muscleGroup: 'chest' },
            { id: 'p17-e14', name: 'Diamond Push Ups', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'arms' },
            { id: 'p17-e15', name: 'L Sit', sets: 5, reps: '20s', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e4', name: 'Plank', sets: 5, reps: '60s', restSeconds: 40, muscleGroup: 'core' },
          ] },
          { label: 'Legs — Thighs, Calves, Glutes', isRest: false, exercises: [
            { id: 'p17-e16', name: 'Jumping Lunges', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e17', name: 'Jumping Squats', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e18', name: 'Pistol Squats', sets: 5, reps: '8-10', restSeconds: 40, muscleGroup: 'legs' },
            { id: 'p17-e19', name: 'Sissy Squats', sets: 5, reps: '8-10', restSeconds: 40, muscleGroup: 'legs' },
          ] },
          { label: 'Pull — Back, Biceps, Abs', isRest: false, exercises: [
            { id: 'p17-e9', name: 'Pull Ups', sets: 5, reps: '16-18', restSeconds: 40, muscleGroup: 'back', notes: 'Final week — push every set as close to clean failure as your form allows.' },
            { id: 'p17-e10', name: 'Chin Ups', sets: 5, reps: '16-18', restSeconds: 40, muscleGroup: 'back' },
            { id: 'p17-e20', name: 'Sit Ups', sets: 5, reps: '10-12', restSeconds: 40, muscleGroup: 'core' },
            { id: 'p17-e21', name: 'Superman Plank', sets: 5, reps: '50s', restSeconds: 40, muscleGroup: 'core' },
          ] },
          rest(),
        ],
      },
    ],
  },

  // ── P18: Kettlebell Warfare — 90-Day Protocol ────────────────────────────
  // ── P19: French Foreign Legion: 90-Day Protocol ──────────────────────────
  {
    id: 'p19',
    name: 'French Foreign Legion: 90-Day Protocol',
    description: 'Not an official French Foreign Legion training plan — a realistic civilian program built to develop the strength, endurance, work capacity, and mental toughness Legionnaires train for. 90 days, 3 phases, 6 days a week, gym + rucksack + open ground.\n\nPhase 1 (Weeks 1-4): Foundation. Build the base — full-body strength, easy running, short rucks, and bodyweight conditioning — before load and pace start climbing.\n\nPhase 2 (Weeks 5-8): Build. Heavier lifts, interval running, longer/heavier ruck marches, and military-style conditioning circuits. This is where the volume and intensity really start to bite.\n\nWeek 9: Deload. Same movement patterns, meaningfully lighter — the reset that makes the final push survivable instead of a burnout risk. Don\'t skip it.\n\nPhase 3 (Weeks 10-13): Legion Ready. Peak strength work, hill sprints and tempo runs, your heaviest ruck marches, and a full Legion Challenge finale in the last training day of every week: timed 10K, max pull-ups, max push-ups and sit-ups in 2 minutes, a farmer carry test, and a full-body conditioning gauntlet.\n\nRucking progression targets 20-35kg over 5-20km on mixed terrain; running progression covers 1.5K, 5K, and 10K paces through easy runs, tempo runs, intervals, and fartlek work. Build toward 15-20 strict pull-ups, 80-100 push-ups, and 80+ sit-ups by the final phase. Train hard, recover on purpose, and respect the load progression — it\'s deliberate.',
    level: 'advanced',
    goal: 'endurance',
    weeks: 13,
    daysPerWeek: 6,
    isPublic: true,
    createdBy: 'system',
    exercises: [
      { id: 'p19-e1', name: 'Barbell Back Squat', sets: 4, reps: 8, restSeconds: 120, muscleGroup: 'legs' },
      { id: 'p19-e2', name: 'Push-Up', sets: 4, reps: 15, restSeconds: 60, muscleGroup: 'chest' },
      { id: 'p19-e3', name: 'Pull-Up', sets: 4, reps: 6, restSeconds: 90, muscleGroup: 'back', notes: 'Use a band or box-assist if needed — build toward strict reps.' },
      { id: 'p19-e4', name: 'Dumbbell Row', sets: 4, reps: 12, restSeconds: 75, muscleGroup: 'back' },
      { id: 'p19-e5', name: 'Plank', sets: 3, reps: '45s', restSeconds: 45, muscleGroup: 'core' },
      { id: 'p19-e6', name: 'Easy Run', sets: 1, reps: 30, restSeconds: 0, muscleGroup: 'cardio', isCardio: true, notes: '5K at a conversational pace — this is base-building, not a test.' },
      { id: 'p19-e7', name: 'Ruck March', sets: 1, reps: 60, restSeconds: 0, muscleGroup: 'cardio', isCardio: true, notes: '5K, 15-20kg pack, steady pace on mixed terrain.' },
      { id: 'p19-e8', name: 'Burpee', sets: 4, reps: 15, restSeconds: 45, muscleGroup: 'full-body' },
      { id: 'p19-e9', name: 'Box Jump', sets: 3, reps: 10, restSeconds: 60, muscleGroup: 'legs' },
      { id: 'p19-e10', name: 'Bear Crawl', sets: 3, reps: '30s', restSeconds: 45, muscleGroup: 'full-body' },
      { id: 'p19-e11', name: 'Kettlebell Swing', sets: 4, reps: 20, restSeconds: 45, muscleGroup: 'full-body' },
      { id: 'p19-e12', name: 'Romanian Deadlift', sets: 4, reps: 10, restSeconds: 90, muscleGroup: 'legs' },
    ],
    schedule: [
      { label: 'Full-Body Strength', isRest: false, exercises: [
        { id: 'p19-e1', name: 'Barbell Back Squat', sets: 4, reps: 8, restSeconds: 120, muscleGroup: 'legs' },
        { id: 'p19-e2', name: 'Push-Up', sets: 4, reps: 15, restSeconds: 60, muscleGroup: 'chest' },
        { id: 'p19-e4', name: 'Dumbbell Row', sets: 4, reps: 12, restSeconds: 75, muscleGroup: 'back' },
        { id: 'p19-e5', name: 'Plank', sets: 3, reps: '45s', restSeconds: 45, muscleGroup: 'core' },
      ] },
      { label: 'Easy Run + Core', isRest: false, exercises: [
        { id: 'p19-e6', name: 'Easy Run', sets: 1, reps: 30, restSeconds: 0, muscleGroup: 'cardio', isCardio: true, notes: '5K conversational pace.' },
        { id: 'p19-e13', name: 'Hanging Knee Raise', sets: 3, reps: 12, restSeconds: 45, muscleGroup: 'core' },
        { id: 'p19-e14', name: 'Russian Twist', sets: 3, reps: 20, restSeconds: 45, muscleGroup: 'core' },
      ] },
      { label: 'Upper Body + Pull-Up Progression', isRest: false, exercises: [
        { id: 'p19-e3', name: 'Pull-Up', sets: 4, reps: 6, restSeconds: 90, muscleGroup: 'back', notes: 'Assisted if needed — track reps every session.' },
        { id: 'p19-e15', name: 'Overhead Press', sets: 4, reps: 8, restSeconds: 90, muscleGroup: 'shoulders' },
        { id: 'p19-e2', name: 'Push-Up', sets: 3, reps: 15, restSeconds: 60, muscleGroup: 'chest' },
        { id: 'p19-e16', name: 'Farmer\'s Carry', sets: 3, reps: 40, restSeconds: 60, muscleGroup: 'core', notes: 'Heavy dumbbells or kettlebells, 40m per set.' },
      ] },
      { label: 'Ruck March', isRest: false, exercises: [
        { id: 'p19-e7', name: 'Ruck March', sets: 1, reps: 60, restSeconds: 0, muscleGroup: 'cardio', isCardio: true, notes: '5K, 15-20kg pack, steady pace, mixed terrain if possible.' },
      ] },
      { label: 'Lower Body + Core', isRest: false, exercises: [
        { id: 'p19-e12', name: 'Romanian Deadlift', sets: 4, reps: 10, restSeconds: 90, muscleGroup: 'legs' },
        { id: 'p19-e17', name: 'Walking Lunge', sets: 3, reps: 12, restSeconds: 75, muscleGroup: 'legs', notes: 'Per leg.' },
        { id: 'p19-e18', name: 'Step-Up', sets: 3, reps: 10, restSeconds: 60, muscleGroup: 'legs', notes: 'Per leg — use a bench or box.' },
        { id: 'p19-e5', name: 'Plank', sets: 3, reps: '45s', restSeconds: 45, muscleGroup: 'core' },
      ] },
      { label: 'Conditioning Circuit', isRest: false, exercises: [
        { id: 'p19-e8', name: 'Burpee', sets: 4, reps: 15, restSeconds: 45, muscleGroup: 'full-body' },
        { id: 'p19-e9', name: 'Box Jump', sets: 3, reps: 10, restSeconds: 60, muscleGroup: 'legs' },
        { id: 'p19-e10', name: 'Bear Crawl', sets: 3, reps: '30s', restSeconds: 45, muscleGroup: 'full-body' },
        { id: 'p19-e19', name: 'Mountain Climbers', sets: 3, reps: 30, restSeconds: 45, muscleGroup: 'core' },
      ] },
      rest(),
    ],
    phases: [
      {
        id: 'p19-ph1',
        label: 'Phase 1: Foundation',
        startWeek: 1,
        endWeek: 4,
        schedule: [
          { label: 'Full-Body Strength', isRest: false, exercises: [
            { id: 'p19-e1', name: 'Barbell Back Squat', sets: 4, reps: 8, restSeconds: 120, muscleGroup: 'legs' },
            { id: 'p19-e2', name: 'Push-Up', sets: 4, reps: 15, restSeconds: 60, muscleGroup: 'chest' },
            { id: 'p19-e4', name: 'Dumbbell Row', sets: 4, reps: 12, restSeconds: 75, muscleGroup: 'back' },
            { id: 'p19-e5', name: 'Plank', sets: 3, reps: '45s', restSeconds: 45, muscleGroup: 'core' },
          ] },
          { label: 'Easy Run + Core', isRest: false, exercises: [
            { id: 'p19-e6', name: 'Easy Run', sets: 1, reps: 30, restSeconds: 0, muscleGroup: 'cardio', isCardio: true, notes: '5K conversational pace — build the aerobic base.' },
            { id: 'p19-e13', name: 'Hanging Knee Raise', sets: 3, reps: 12, restSeconds: 45, muscleGroup: 'core' },
            { id: 'p19-e14', name: 'Russian Twist', sets: 3, reps: 20, restSeconds: 45, muscleGroup: 'core' },
          ] },
          { label: 'Upper Body + Pull-Up Progression', isRest: false, exercises: [
            { id: 'p19-e3', name: 'Pull-Up', sets: 4, reps: 6, restSeconds: 90, muscleGroup: 'back', notes: 'Assisted if needed — log reps every session, chase strict form first.' },
            { id: 'p19-e15', name: 'Overhead Press', sets: 4, reps: 8, restSeconds: 90, muscleGroup: 'shoulders' },
            { id: 'p19-e2', name: 'Push-Up', sets: 3, reps: 15, restSeconds: 60, muscleGroup: 'chest' },
            { id: 'p19-e16', name: 'Farmer\'s Carry', sets: 3, reps: 40, restSeconds: 60, muscleGroup: 'core', notes: 'Heavy dumbbells or kettlebells, 40m per set.' },
          ] },
          { label: 'Ruck March', isRest: false, exercises: [
            { id: 'p19-e7', name: 'Ruck March', sets: 1, reps: 60, restSeconds: 0, muscleGroup: 'cardio', isCardio: true, notes: 'Week 1-2: 5K @ 15kg. Week 3-4: 8K @ 18-20kg. Steady pace, mixed terrain if possible.' },
          ] },
          { label: 'Lower Body + Core', isRest: false, exercises: [
            { id: 'p19-e12', name: 'Romanian Deadlift', sets: 4, reps: 10, restSeconds: 90, muscleGroup: 'legs' },
            { id: 'p19-e17', name: 'Walking Lunge', sets: 3, reps: 12, restSeconds: 75, muscleGroup: 'legs', notes: 'Per leg.' },
            { id: 'p19-e18', name: 'Step-Up', sets: 3, reps: 10, restSeconds: 60, muscleGroup: 'legs', notes: 'Per leg — use a bench or box.' },
            { id: 'p19-e5', name: 'Plank', sets: 3, reps: '45s', restSeconds: 45, muscleGroup: 'core' },
          ] },
          { label: 'Conditioning Circuit', isRest: false, exercises: [
            { id: 'p19-e8', name: 'Burpee', sets: 4, reps: 15, restSeconds: 45, muscleGroup: 'full-body' },
            { id: 'p19-e9', name: 'Box Jump', sets: 3, reps: 10, restSeconds: 60, muscleGroup: 'legs' },
            { id: 'p19-e10', name: 'Bear Crawl', sets: 3, reps: '30s', restSeconds: 45, muscleGroup: 'full-body' },
            { id: 'p19-e19', name: 'Mountain Climbers', sets: 3, reps: 30, restSeconds: 45, muscleGroup: 'core' },
          ] },
          rest(),
        ],
      },
      {
        id: 'p19-ph2',
        label: 'Phase 2: Build',
        startWeek: 5,
        endWeek: 8,
        schedule: [
          { label: 'Heavy Full-Body Strength', isRest: false, exercises: [
            { id: 'p19-e20', name: 'Front Squat', sets: 5, reps: 6, restSeconds: 150, muscleGroup: 'legs' },
            { id: 'p19-e21', name: 'Conventional Deadlift', sets: 4, reps: 5, restSeconds: 180, muscleGroup: 'back' },
            { id: 'p19-e15', name: 'Overhead Press', sets: 4, reps: 6, restSeconds: 120, muscleGroup: 'shoulders' },
            { id: 'p19-e5', name: 'Plank', sets: 3, reps: '60s', restSeconds: 45, muscleGroup: 'core' },
          ] },
          { label: 'Interval Running + Core', isRest: false, exercises: [
            { id: 'p19-e22', name: 'Interval Run (400m Repeats)', sets: 8, reps: '400m', restSeconds: 90, muscleGroup: 'cardio', isCardio: true, notes: '8x400m at 5K race pace, jog-recover between reps.' },
            { id: 'p19-e13', name: 'Hanging Knee Raise', sets: 4, reps: 15, restSeconds: 45, muscleGroup: 'core' },
            { id: 'p19-e14', name: 'Russian Twist', sets: 4, reps: 25, restSeconds: 45, muscleGroup: 'core' },
          ] },
          { label: 'Upper Body + Weighted Pull-Ups', isRest: false, exercises: [
            { id: 'p19-e3', name: 'Weighted Pull-Up', sets: 5, reps: 5, restSeconds: 120, muscleGroup: 'back', notes: 'Add light weight if strict bodyweight reps are solid; otherwise max strict reps.' },
            { id: 'p19-e23', name: 'Bench Press', sets: 4, reps: 8, restSeconds: 90, muscleGroup: 'chest' },
            { id: 'p19-e2', name: 'Push-Up', sets: 3, reps: 25, restSeconds: 45, muscleGroup: 'chest' },
            { id: 'p19-e16', name: 'Farmer\'s Carry', sets: 4, reps: 50, restSeconds: 60, muscleGroup: 'core', notes: '50m per set, heavier load than Phase 1.' },
          ] },
          { label: 'Ruck March', isRest: false, exercises: [
            { id: 'p19-e7', name: 'Ruck March', sets: 1, reps: 90, restSeconds: 0, muscleGroup: 'cardio', isCardio: true, notes: 'Week 5-6: 10K @ 22-25kg. Week 7-8: 12K @ 25-28kg. Push the pace on flat sections.' },
          ] },
          { label: 'Lower Body + Loaded Carries', isRest: false, exercises: [
            { id: 'p19-e1', name: 'Barbell Back Squat', sets: 5, reps: 6, restSeconds: 150, muscleGroup: 'legs' },
            { id: 'p19-e12', name: 'Romanian Deadlift', sets: 4, reps: 8, restSeconds: 90, muscleGroup: 'legs' },
            { id: 'p19-e24', name: 'Sandbag Carry', sets: 4, reps: 40, restSeconds: 60, muscleGroup: 'core', notes: '40m per set, heaviest sandbag you can control.' },
            { id: 'p19-e18', name: 'Step-Up', sets: 3, reps: 12, restSeconds: 60, muscleGroup: 'legs', notes: 'Per leg, weighted vest if available.' },
          ] },
          { label: 'Military Conditioning Circuit', isRest: false, exercises: [
            { id: 'p19-e25', name: 'Thruster', sets: 4, reps: 12, restSeconds: 60, muscleGroup: 'full-body' },
            { id: 'p19-e26', name: 'Shuttle Run', sets: 5, reps: '40m', restSeconds: 45, muscleGroup: 'cardio', isCardio: true },
            { id: 'p19-e11', name: 'Kettlebell Swing', sets: 4, reps: 20, restSeconds: 45, muscleGroup: 'full-body' },
            { id: 'p19-e8', name: 'Burpee', sets: 4, reps: 20, restSeconds: 45, muscleGroup: 'full-body' },
          ] },
          rest(),
        ],
      },
      // Deload — same movement patterns as Phase 2, meaningfully lighter.
      // Going straight from Build into the heaviest ruck loads and the
      // Legion Challenge finale without a break is exactly the kind of
      // burnout risk this program is designed to avoid.
      {
        id: 'p19-deload',
        label: 'Week 9: Deload',
        startWeek: 9,
        endWeek: 9,
        schedule: [
          { label: 'Light Full-Body', isRest: false, exercises: [
            { id: 'p19-e1', name: 'Barbell Back Squat', sets: 3, reps: 8, restSeconds: 120, muscleGroup: 'legs', notes: '~60% of your Phase 2 working weight.' },
            { id: 'p19-e2', name: 'Push-Up', sets: 3, reps: 12, restSeconds: 60, muscleGroup: 'chest' },
            { id: 'p19-e4', name: 'Dumbbell Row', sets: 3, reps: 10, restSeconds: 75, muscleGroup: 'back' },
            { id: 'p19-e5', name: 'Plank', sets: 2, reps: '45s', restSeconds: 45, muscleGroup: 'core' },
          ] },
          { label: 'Easy Run', isRest: false, exercises: [
            { id: 'p19-e6', name: 'Easy Run', sets: 1, reps: 20, restSeconds: 0, muscleGroup: 'cardio', isCardio: true, notes: 'Short and easy — no pace targets this week.' },
          ] },
          { label: 'Light Upper Body', isRest: false, exercises: [
            { id: 'p19-e3', name: 'Pull-Up', sets: 3, reps: 5, restSeconds: 90, muscleGroup: 'back', notes: 'Bodyweight only, stop well short of failure.' },
            { id: 'p19-e15', name: 'Overhead Press', sets: 3, reps: 8, restSeconds: 90, muscleGroup: 'shoulders', notes: '~60% of your Phase 2 working weight.' },
          ] },
          { label: 'Short Ruck', isRest: false, exercises: [
            { id: 'p19-e7', name: 'Ruck March', sets: 1, reps: 45, restSeconds: 0, muscleGroup: 'cardio', isCardio: true, notes: '5K, light load (~15kg), easy pace.' },
          ] },
          { label: 'Light Lower Body', isRest: false, exercises: [
            { id: 'p19-e12', name: 'Romanian Deadlift', sets: 3, reps: 10, restSeconds: 90, muscleGroup: 'legs', notes: '~60% of your Phase 2 working weight.' },
            { id: 'p19-e17', name: 'Walking Lunge', sets: 2, reps: 10, restSeconds: 75, muscleGroup: 'legs', notes: 'Per leg, bodyweight.' },
          ] },
          { label: 'Mobility + Light Conditioning', isRest: false, exercises: [
            { id: 'p19-e19', name: 'Mountain Climbers', sets: 2, reps: 20, restSeconds: 45, muscleGroup: 'core' },
            { id: 'p19-e10', name: 'Bear Crawl', sets: 2, reps: '20s', restSeconds: 45, muscleGroup: 'full-body' },
          ] },
          rest(),
        ],
      },
      {
        id: 'p19-ph3',
        label: 'Phase 3: Legion Ready',
        startWeek: 10,
        endWeek: 13,
        schedule: [
          { label: 'Peak Strength', isRest: false, exercises: [
            { id: 'p19-e1', name: 'Barbell Back Squat', sets: 5, reps: 4, restSeconds: 180, muscleGroup: 'legs' },
            { id: 'p19-e21', name: 'Conventional Deadlift', sets: 5, reps: 3, restSeconds: 210, muscleGroup: 'back' },
            { id: 'p19-e23', name: 'Bench Press', sets: 4, reps: 5, restSeconds: 150, muscleGroup: 'chest' },
            { id: 'p19-e5', name: 'Plank', sets: 3, reps: '75s', restSeconds: 45, muscleGroup: 'core' },
          ] },
          { label: 'Tempo Run + Hill Sprints', isRest: false, exercises: [
            { id: 'p19-e27', name: 'Tempo Run', sets: 1, reps: 25, restSeconds: 0, muscleGroup: 'cardio', isCardio: true, notes: '5K at a "comfortably hard" pace you could hold for the full distance.' },
            { id: 'p19-e28', name: 'Hill Sprint', sets: 6, reps: '30s', restSeconds: 90, muscleGroup: 'cardio', isCardio: true, notes: 'Walk back down for recovery.' },
          ] },
          { label: 'Max Pull-Ups + Upper Strength', isRest: false, exercises: [
            { id: 'p19-e3', name: 'Weighted Pull-Up', sets: 5, reps: 5, restSeconds: 120, muscleGroup: 'back', notes: 'Working toward 15-20 strict bodyweight reps by the final week.' },
            { id: 'p19-e15', name: 'Overhead Press', sets: 4, reps: 6, restSeconds: 120, muscleGroup: 'shoulders' },
            { id: 'p19-e2', name: 'Push-Up', sets: 4, reps: 25, restSeconds: 45, muscleGroup: 'chest', notes: 'Working toward 80-100 total reps across sets by the final week.' },
          ] },
          { label: 'Heavy Ruck March', isRest: false, exercises: [
            { id: 'p19-e7', name: 'Ruck March', sets: 1, reps: 150, restSeconds: 0, muscleGroup: 'cardio', isCardio: true, notes: 'Week 10-11: 15K @ 28-30kg. Week 12-13: 18-20K @ 30-35kg. Mixed terrain, sustained pace.' },
          ] },
          { label: 'Lower Strength + Loaded Carry Gauntlet', isRest: false, exercises: [
            { id: 'p19-e20', name: 'Front Squat', sets: 5, reps: 5, restSeconds: 150, muscleGroup: 'legs' },
            { id: 'p19-e24', name: 'Sandbag Carry', sets: 4, reps: 60, restSeconds: 60, muscleGroup: 'core', notes: '60m per set, heaviest sandbag you can control.' },
            { id: 'p19-e16', name: 'Farmer\'s Carry', sets: 4, reps: 60, restSeconds: 60, muscleGroup: 'core', notes: '60m per set, heaviest pair you can control.' },
          ] },
          // The last training day of every week in this phase — culminates
          // in the full Legion Challenge in week 13.
          { label: 'Legion Challenge', isRest: false, exercises: [
            { id: 'p19-e29', name: 'Timed 10K Run', sets: 1, reps: 60, restSeconds: 0, muscleGroup: 'cardio', isCardio: true, notes: 'Race it. Log your time and try to beat it each week.' },
            { id: 'p19-e30', name: 'Max Pull-Ups (AMRAP)', sets: 1, reps: 1, restSeconds: 120, muscleGroup: 'back', notes: 'One all-out set to failure, strict form.' },
            { id: 'p19-e31', name: 'Max Push-Ups (2 min)', sets: 1, reps: 1, restSeconds: 120, muscleGroup: 'chest', notes: 'As many strict reps as possible in 2 minutes.' },
            { id: 'p19-e32', name: 'Max Sit-Ups (2 min)', sets: 1, reps: 1, restSeconds: 120, muscleGroup: 'core', notes: 'As many strict reps as possible in 2 minutes.' },
            { id: 'p19-e16', name: 'Farmer\'s Carry Test', sets: 1, reps: 100, restSeconds: 0, muscleGroup: 'core', notes: 'Heaviest pair you can carry, max distance in one unbroken set.' },
            { id: 'p19-e8', name: 'Full-Body Conditioning Gauntlet', sets: 5, reps: 15, restSeconds: 30, muscleGroup: 'full-body', notes: 'Burpees — 5 rounds of 15, 30s rest between rounds. The Legion finisher.' },
          ] },
          rest(),
        ],
      },
    ],
  },
];

/** Look up a mock program by id. Returns null if not found. */
export function getMockProgram(id: string): Program | null {
  return MOCK_PROGRAMS.find((p) => p.id === id) ?? null;
}

// ---------------------------------------------------------------------------
// Program matching — onboarding assigns a user into an existing plan from
// the library (admin-created programs in Firestore, or these seed programs
// as a fallback) rather than having AI invent a new one from scratch. This
// keeps quality consistent (a human designed every plan) and cuts an entire
// OpenAI round-trip out of onboarding.
// ---------------------------------------------------------------------------

const GOAL_TO_PROGRAM_GOAL: Record<string, Program['goal']> = {
  'military-prep': 'endurance',
  'lose-fat': 'weight-loss',
  'build-muscle': 'hypertrophy',
  recomposition: 'hypertrophy',
  strength: 'strength',
};

const AGE_LABEL: Record<string, string> = { '18-29': '18 to 29', '30-39': '30 to 39', '40-49': '40 to 49', '50-plus': '50 and over' };

/**
 * Why a program does not suit the answers given, in a few words, or null
 * when it does. The same three facts the matcher excludes on (sex, age,
 * equipment), stated instead of applied: the program list in onboarding shows
 * every program and lets the member choose, so a poor fit is labelled, not
 * hidden.
 */
export function programMisfit(p: Program, sex?: string, equipment?: string, age?: number): string | null {
  if (sex && p.targetGender && p.targetGender !== 'anyone' && p.targetGender !== sex) {
    return p.targetGender === 'female' ? 'Written for women' : 'Written for men';
  }
  const bracket = ageBracketFor(age);
  if (bracket && p.ageBrackets?.length && !p.ageBrackets.includes(bracket)) {
    return `Written for ages ${p.ageBrackets.map((b) => AGE_LABEL[b] ?? b).join(', ')}`;
  }
  if (equipment) {
    const need = estimateEquipmentTier(p);
    const listed = p.suitableEquipment?.length ? p.suitableEquipment.includes(equipment as 'minimal' | 'home' | 'full-gym') : null;
    const over = equipment === 'minimal' ? need !== 'minimal' : listed === null ? (EQUIPMENT_RANK[need] ?? 0) > (EQUIPMENT_RANK[equipment] ?? 0) : !listed;
    if (over) {
      if (need === 'full-gym') return 'Needs a full gym';
      if (need === 'home') return 'Needs dumbbells or kettlebells';
      return equipment === 'full-gym' ? 'Written for training at home' : 'Not written for your equipment';
    }
  }
  return null;
}

/** Whether a program is written for this goal, by its own category or by the admin naming it for the goal. */
export function programServesGoal(p: Pick<Program, 'goal' | 'recommendedForGoals'>, goal: string): boolean {
  return p.goal === (GOAL_TO_PROGRAM_GOAL[goal] ?? goal) || p.recommendedForGoals?.includes(goal as FitnessGoal) === true;
}

/**
 * Scores every candidate program against the user's onboarding answers and
 * returns the best fit. Sex/height/weight are deliberately NOT used to
 * hard include/exclude programs — every program is appropriate for any
 * athlete; biometrics only matter for calorie targets (handled separately)
 * and for calibrating starting loads once training, not for which plan gets
 * picked. `sex` is an optional soft signal: a gender-targeted program gets
 * a small nudge for a matching user — a nudge, never an exclusion, so a
 * real coach isn't overridden by a single onboarding answer.
 *
 * There used to be a `hasLimitations` penalty here that dropped advanced
 * programs for anyone reporting an injury. Nothing had fed it since the
 * health questions moved to the coaching application, so it was scoring
 * every user identically; this is not a rehab product and the screen that
 * would have fed it is not coming back, so the parameter is gone rather
 * than left looking live.
 */
// Programs don't carry an explicit equipment tag, so this estimates the
// heaviest equipment tier a program actually requires by scanning its own
// exercise names — 'barbell' implies a full gym/rack, kettlebell/dumbbell
// implies at-home free weights are enough, anything else is bodyweight-only.
// Used only as a soft nudge against a user's stated equipment access, same
// spirit as the sex signal above: never a hard exclusion.
const EQUIPMENT_RANK: Record<string, number> = { minimal: 0, home: 1, 'full-gym': 2 };

/**
 * `p.exercises` is the flat legacy list and, on a phased program, a stale
 * ten-item leftover rather than the 70-odd exercises actually prescribed. The
 * equipment estimate used to read only that list, so Alpha Bulk — barbells,
 * cables, machines — scored as "home" kit and was recommended to people who
 * had told onboarding they owned nothing. The user's equipment answer was
 * asked for and then ignored. Same class of bug as the day-numbering one:
 * code reading the flat fallback instead of the phases.
 */
/**
 * Judged per exercise, then the program takes the heaviest tier it contains.
 *
 * Per exercise matters: "Dumbbell Bench Press" and "Dumbbell Romanian
 * Deadlift" contain the words "bench press" and "deadlift", and a whole-string
 * regex flagged Burn Ops — a program whose own description says "dumbbells +
 * bodyweight, no gym required" — as full-gym on the strength of those two
 * names. The implement named in the exercise wins over the movement pattern.
 */
function exerciseTier(name: string): 0 | 1 | 2 {
  const n = name.toLowerCase();
  const handheld = /kettlebell|dumbbell|\bdb\b|\bkb\b|band|resistance band/.test(n);
  // Gym-only markers that no handheld prefix can soften.
  if (/barbell|smith|machine|cable|leg press|lat pulldown|pec deck|hack squat|\bbb\b/.test(n)) return 2;
  if (handheld) return 1;
  // Bare "bench press" / "deadlift" / "squat" with no implement named is the
  // barbell version by convention.
  if (/bench press|deadlift|back squat|front squat|overhead press|power clean|snatch/.test(n)) return 2;
  return 0;
}

export function estimateEquipmentTier(p: Program): 'minimal' | 'home' | 'full-gym' {
  // An admin's explicit answer always wins. Everything below is a guess
  // made from exercise names, and a guess should never override someone who
  // actually knows — one mis-read name was enough to put a home program out
  // of reach of every member it was written for.
  if (p.equipmentTier) return p.equipmentTier;
  const fromPhases = (p.phases ?? []).flatMap((ph) => ph.schedule ?? []);
  const days = fromPhases.length > 0 ? fromPhases : (p.schedule ?? []);
  const names = [
    ...days.flatMap((d) => (d.exercises ?? []).map((e) => e.name)),
    ...(p.exercises ?? []).map((e) => e.name),
  ];
  const max = names.reduce<0 | 1 | 2>((m, n) => Math.max(m, exerciseTier(n)) as 0 | 1 | 2, 0);
  return max === 2 ? 'full-gym' : max === 1 ? 'home' : 'minimal';
}

/**
 * Every eligible program, best first — the same scoring pickBestProgram
 * has always used, returned in full instead of cut to one.
 *
 * The onboarding reveal shows the top match and offers the next two as
 * "also fits you". Those alternatives come from THIS list, after the sex,
 * age and equipment exclusions, so an alternative is always a program the
 * member can actually do — never a way back to a program the filters
 * removed. Returning the ranking rather than re-scoring elsewhere keeps
 * one matcher, no drift.
 */
export function rankPrograms(
  pool: Program[],
  goal: string,
  experience: string,
  trainingDays: number,
  sex?: string,
  equipment?: string,
  // Weeks needed to reach the user's chosen goal weight at a safe rate
  // (see estimateWeightGoalTimeline in lib/tdee.ts) — a program whose
  // total duration is wildly shorter or longer than that timeline is a
  // worse fit even if goal/level/days all match, e.g. a 4-week program for
  // someone whose weight goal realistically needs 6 months. Capped at 10
  // points (same ceiling as the goal-category match) so it's a real factor
  // without swamping every other signal.
  estimatedWeeksToGoal?: number,
  // Collected by onboarding since the biometrics step existed, and never
  // passed here until the catalogue's over-fifty program turned out to be
  // reachable by anyone of any age.
  age?: number,
  // How long the member said they can train (minutes). A soft factor: see
  // sessionLengthPenalty in lib/sessionFit.
  sessionMinutes?: number
): Program[] {
  if (pool.length === 0) return [];
  const bracket = ageBracketFor(age);
  const targetGoal = GOAL_TO_PROGRAM_GOAL[goal] ?? goal;
  const levelRank: Record<string, number> = { beginner: 0, intermediate: 1, advanced: 2 };
  const userEquipmentRank = equipment ? EQUIPMENT_RANK[equipment] : undefined;

  // A program written for the other sex is not a candidate, it is a wrong
  // answer. As a -3 penalty it lost to the +6 for a level match: with only
  // one beginner hypertrophy program in the catalogue, and that one being the
  // women's program, every man who picked "Build Muscle" as a beginner at 4-5
  // days was handed Valkyrie. Simulated over the live catalogue: 8 of 96
  // onboarding combinations. It is excluded outright, unless it is genuinely
  // the only thing available.
  const wrongSex = (p: Program) => !!sex && !!p.targetGender && p.targetGender !== 'anyone' && p.targetGender !== sex;
  const bySex = pool.some((p) => !wrongSex(p)) ? pool.filter((p) => !wrongSex(p)) : pool;

  // Age is the same kind of rule as sex: a program the admin restricted to
  // certain ages is a wrong answer for anyone outside them, not a penalty.
  // No bracket (age not given, or under 18) excludes nothing — a member who
  // did not say their age must still be able to reach every program.
  const wrongAge = (p: Program) => !!bracket && !!p.ageBrackets?.length && !p.ageBrackets.includes(bracket);
  const byAge = bySex.some((p) => !wrongAge(p)) ? bySex.filter((p) => !wrongAge(p)) : bySex;

  // Equipment is now an exclusion too, for the same reason and with the same
  // escape hatch.
  //
  // As a -5-per-tier penalty it lost to the +10 for a goal match: a fat-loss
  // program needing dumbbells still beat a bodyweight program of another
  // goal. Swept across every onboarding combination, 92 of 360 — better than
  // a quarter of members — were handed a program demanding kit they had just
  // told us they do not own, while something they could actually do sat in
  // the catalogue.
  //
  // The old reasoning was that the app substitutes movements when equipment
  // is missing, so an over-equipped program is workable. Substitution is a
  // repair, though, and asking someone to repair their plan on day one, on
  // the strength of an answer they gave sixty seconds earlier, is the wrong
  // way round. A program you can do beats a program about the right goal.
  //
  // Still not absolute: if EVERY program needs more kit than they have, the
  // filter would leave nothing, so it falls back to the whole set and the
  // -5-per-tier penalty below picks the least over-equipped one.
  // An explicit list is the whole answer: offered to exactly these answers
  // and no others. Only when a program has none does the inferred tier
  // decide, in which case it means "this much kit or more".
  const unsuitable = (p: Program) => {
    if (!equipment) return false;
    // Bodyweight only is a physical fact, not a preference: someone with no
    // kit cannot do a kettlebell or dumbbell program, whatever box was ticked
    // on it. Live, every "no equipment" fat-loss answer was getting Burn Ops
    // (dumbbells and a barbell) because its list said minimal/home/full.
    // So for them the program itself must be bodyweight, by the admin's
    // explicit tier or by its exercises.
    if (equipment === 'minimal' && estimateEquipmentTier(p) !== 'minimal') return true;
    if (p.suitableEquipment?.length) return !p.suitableEquipment.includes(equipment as 'minimal' | 'home' | 'full-gym');
    return (EQUIPMENT_RANK[estimateEquipmentTier(p)] ?? 0) > (userEquipmentRank ?? 0);
  };
  const candidates = byAge.some((p) => !unsuitable(p)) ? byAge.filter((p) => !unsuitable(p)) : byAge;

  const scored = candidates.map((p) => {
    let score = 0;
    // The admin's explicit routing beats every inference below it.
    //
    // At 14 it clears the category match (10) outright, so a program the
    // admin named for "Selection Prep" wins over one that merely carries
    // the endurance label — which is the entire point of the control. It
    // is additive with the category match rather than exclusive, so a
    // program that is both stays ahead of one that is only recommended.
    //
    // It cannot reach across a hard exclusion: sex and equipment filter the
    // pool BEFORE scoring, so recommending a full-gym program for Lose Fat
    // still never sends it to somebody training in a bedroom. Those are
    // answers about what the member can physically do; this is an opinion
    // about what they should do.
    const recommended = p.recommendedForGoals?.includes(goal as FitnessGoal) === true;
    if (recommended) score += 14;
    // A program written FOR this member's age edges out an otherwise equal
    // general one. Small on purpose: it settles ties, it does not outrank
    // the goal (10) or a recommendation (14) — a 60-year-old who asked to
    // lose fat still gets the fat-loss program, not the over-fifty
    // strength one. The admin can make the over-fifty program win outright
    // by also recommending it for a goal.
    if (bracket && p.ageBrackets?.includes(bracket)) score += 3;
    if (p.goal === targetGoal) score += 10;
    else if (p.goal === 'general') score += 4; // general programs are a reasonable fallback for any goal
    const levelGap = Math.abs((levelRank[p.level] ?? 1) - (levelRank[experience] ?? 1));
    score += levelGap === 0 ? 6 : levelGap === 1 ? 2 : 0;
    // Two points per day of difference, not one. At one point, a goal match
    // (+10) outweighed being asked for six days by someone who said three —
    // simulated across every onboarding combination, 40% of people were sent
    // a program two or more days off what they said they could do. Days are
    // the commitment the person can actually keep; the goal label is the
    // commitment they'd like to keep. Weight the real one more.
    // Days per week is a preference, not a fit. Programs advance day by day
    // from a slot pointer (getNextSession), never by the calendar, so a
    // six-day program done three days a week simply takes twice as long —
    // it does not break. At -2 a day this outweighed the goal itself: a
    // beginner who asked for three days and "lose fat" was steered off the
    // only fat-loss program to a strength one. Now a light tiebreak between
    // programs that already match on goal and level.
    score -= 0.5 * Math.abs(p.daysPerWeek - trainingDays);
    // A program with real phases is a better product than the same week
    // repeated for twelve — and it is the tie-breaker that lets Legion win
    // anything at all: it scored identically to SAS Selection on every
    // endurance/advanced answer and lost every time to array order.
    if ((p.phases?.length ?? 0) > 1) score += 1;
    // The admin's preferred pick for this goal. Deliberately only applies
    // when the goal actually matches: it is "of the weight-loss programs,
    // send people to this one", not a way to push a strength program at
    // someone who asked to lose fat. At 5 it beats an exact level match
    // (6) only in combination with something else, and never beats the
    // goal itself (10) — so a flagged program cannot hijack other goals.
    if (p.priorityPick && (p.goal === targetGoal || recommended)) score += 5;

    if (sex && p.targetGender && p.targetGender !== 'anyone') {
      score += p.targetGender === sex ? 2 : -3;
    }
    if (userEquipmentRank !== undefined) {
      const programNeedRank = EQUIPMENT_RANK[estimateEquipmentTier(p)];
      // Needing MORE than they have is handled by exclusion above, so this
      // only fires in the fallback case where every program is over tier —
      // there it picks the least over-equipped.
      //
      // Never when the admin listed the suitable answers. The inference
      // said Burn Ops needs a full gym because one exercise is called
      // "Single-Leg Deadlifts"; the admin ticked minimal/home/full-gym. It
      // passed the exclusion on the admin's word and then lost 5 points at
      // home and 10 at minimal on the guess — enough to hand every home
      // fat-loss member to a different program, with nothing in the report
      // to say why. The admin's list is the whole answer here, as it is
      // for the exclusion.
      if (!p.suitableEquipment?.length && programNeedRank > userEquipmentRank) score -= 5 * (programNeedRank - userEquipmentRank);
      // Needing LESS is a mild preference against, which it previously was
      // not: the old rule scored a bodyweight program and a barbell program
      // identically for someone with a full gym, on the grounds that
      // bodyweight is "still a perfectly valid match". It is — but it left
      // equipment contributing nothing at all for anyone at the top tier,
      // so the choice fell to whatever broke the tie next. Someone who
      // answered "advanced, full gym" was being handed beginner home
      // workouts, which reads as the app ignoring both answers.
      //
      // Deliberately small. At 1.5 a tier it settles ties between otherwise
      // equal programs and cannot outrank a goal match (10), an exact level
      // match (6), or rescue a program from the wrong goal — so a gym
      // member with only bodyweight options still gets the right goal
      // rather than nothing.
      // Skipped entirely when the admin listed the suitable answers: they
      // said this program suits a full-gym member, so it is not "under" for
      // them and must not be quietly demoted for it.
      else if (!p.suitableEquipment?.length && programNeedRank < userEquipmentRank) {
        score -= 1.5 * (userEquipmentRank - programNeedRank);
      }
    }
    // An ongoing program has no length to be too short or too long.
    if (estimatedWeeksToGoal && estimatedWeeksToGoal > 0 && p.ongoing !== true) {
      score -= Math.min(10, Math.abs(p.weeks - estimatedWeeksToGoal) * 0.3);
    }
    score -= sessionLengthPenalty(programSessionMinutes(p), sessionMinutes);

    return { p, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.p);
}

/** The single best fit, or null only for an empty pool. */
export function pickBestProgram(
  pool: Program[],
  goal: string,
  experience: string,
  trainingDays: number,
  sex?: string,
  equipment?: string,
  estimatedWeeksToGoal?: number,
  age?: number,
  sessionMinutes?: number
): Program | null {
  return rankPrograms(pool, goal, experience, trainingDays, sex, equipment, estimatedWeeksToGoal, age, sessionMinutes)[0] ?? null;
}

/**
 * Where a day sits in the WHOLE program, counting from day 1.
 *
 * A phase stores one 7-day template covering its week range, so slot 0 of
 * phase 2 is not "day 1" — it is the first day of whatever week that phase
 * begins on. The builder used to label every phase's slots Mon–Sun, which
 * made each new phase look like it restarted the program, and matched
 * nothing the athlete sees: the training screen has always numbered days
 * absolutely (`weekIdx * scheduleLen + idx`).
 *
 * `startWeek` is 1-indexed and admin-editable, so a phase beginning at week 5
 * with a 7-day template starts at day 29.
 */
export function absoluteDayNumber(startWeek: number, slotIndex: number, scheduleLen = 7): number {
  return (Math.max(1, Math.floor(startWeek)) - 1) * scheduleLen + slotIndex + 1;
}

/**
 * Every absolute day one template slot actually covers.
 *
 * A phase spanning weeks 5–7 repeats its template three times, so slot 0 is
 * days 29, 36 and 43 — not just day 29. Callers show the first and mention
 * the rest, so an admin editing "Day 29" knows they are editing three days of
 * the athlete's program, not one.
 */
export function phaseDayOccurrences(
  startWeek: number,
  endWeek: number,
  slotIndex: number,
  scheduleLen = 7,
): number[] {
  const first = Math.max(1, Math.floor(startWeek));
  // A phase whose endWeek is below its startWeek is a half-finished edit, not
  // a reason to return nothing — treat it as a single week.
  const last = Math.max(first, Math.floor(endWeek) || first);
  const out: number[] = [];
  for (let w = first; w <= last; w++) out.push(absoluteDayNumber(w, slotIndex, scheduleLen));
  return out;
}

const WEEKDAY_PREFIX = /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s*[-–—]?\s*/i;

/**
 * Strips weekday prefix from a day label so programs always show
 * theme-based names ("Push Day") rather than calendar names ("Monday - Push Day").
 */
export function stripWeekdayPrefix(label: string): string {
  return label.replace(WEEKDAY_PREFIX, '').trim() || label;
}

/**
 * Returns the 7-day weekly template that applies to a given (1-indexed)
 * week number of a program. If the program defines `phases` (week-ranged
 * blocks — see ProgramPhase), picks whichever phase's range covers that
 * week, falling back to the last defined phase once the program runs
 * longer than its phases cover (e.g. a maintenance phase left undefined
 * past week 12). Programs with no phases just use the single top-level
 * `schedule` for every week, exactly as before phases existed.
 */
export function getScheduleForWeek(program: Program, weekNumber: number): ProgramDay[] | undefined {
  if (program.phases && program.phases.length > 0) {
    const sorted = [...program.phases].sort((a, b) => a.startWeek - b.startWeek);
    // An ongoing program's phases are the weeks of a cycle: after the last
    // week it starts again at week 1, so week 5 of a four-week cycle is week 1.
    const cycle = cycleWeeksOf(program);
    if (cycle) weekNumber = cyclePosition(weekNumber, cycle).week;
    const match = sorted.find((p) => weekNumber >= p.startWeek && weekNumber <= p.endWeek);
    return (match ?? sorted[sorted.length - 1]).schedule;
  }
  return program.schedule;
}

/**
 * Returns the ProgramDay for a given absolute day index since enrollment
 * (not day-of-week — despite the name, callers pass a running count of
 * training days/sessions), resolving through phases first if the program
 * has them, then cycling within that week's 7-day template.
 */
export function getProgramDayForDow(program: Program, dow: number): ProgramDay | null {
  const weekNumber = Math.floor(dow / 7) + 1;
  const schedule = getScheduleForWeek(program, weekNumber);
  if (!schedule || schedule.length === 0) {
    if (program.exercises.length === 0) return null;
    // Flat exercise list — treat every day as a training day
    return { label: 'Training', isRest: false, exercises: program.exercises };
  }
  return schedule[dow % schedule.length] ?? null;
}

/**
 * Total number of TRAINING days (rest slots excluded) across a program's
 * full length — phase-aware, so a program whose later phases train more or
 * fewer days per week is counted correctly instead of approximated by
 * `weeks × daysPerWeek`. Falls back to that approximation only when the
 * program has no schedule at all.
 */
export function getTotalTrainingDays(program: Program): number {
  // No end, so no total. Every reader of activeProgram.totalWorkouts already
  // treats 0 as "no denominator": nothing is ever finished against it.
  if (program.ongoing === true) return 0;
  const weeks = Math.max(1, program.weeks || 1);
  if (!program.schedule?.length && !program.phases?.length) {
    return weeks * (program.daysPerWeek || 1);
  }
  let total = 0;
  for (let w = 1; w <= weeks; w++) {
    const schedule = getScheduleForWeek(program, w);
    total += schedule?.filter((d) => !d.isRest).length ?? 0;
  }
  return Math.max(1, total);
}

/**
 * Program progress measured in DAYS — rest days included — which is how
 * every member already thinks of a program ("12 weeks", "84 days"), and
 * what the schedule list numbers its tiles by. Sessions (training days
 * only) used to be the headline number, so the tile said Day 9 while the
 * ring said 3 of 39, and a rest day moved nothing.
 *
 * `nextSlotIndex` is the slot the member is on next (getNextSession's
 * index, which already advances past served rest days), so days done is
 * simply the slots behind it. Purely derived — nothing new is stored.
 * A program with no schedule (flat exercise list) has no rest days, so
 * days and sessions coincide; an unresolved program falls back to the
 * session counts stored on the enrollment.
 */
export function getProgramDayProgress(
  program: Program | null | undefined,
  enrollment: { completedWorkouts: number; totalWorkouts: number; keepGoing?: boolean },
  nextSlotIndex: number,
): { dayNumber: number; daysDone: number; totalDays: number; pct: number; finished: boolean; ongoing?: boolean; weekNumber?: number; cycleWeeks?: number; cycleNumber?: number; weekInCycle?: number } {
  const totalSessions = Math.max(0, enrollment.totalWorkouts || 0);
  const sessionsDone = Math.max(0, enrollment.completedWorkouts || 0);
  const scheduleLen = program ? (getScheduleForWeek(program, 1)?.length ?? 0) : 0;
  // An ongoing program has no end: it is never finished, whatever totals an
  // older enrollment still carries, and there is no "of Y" or percentage.
  // totalDays 0 is what the screens already read as "no total to show".
  if (program?.ongoing === true) {
    const done = scheduleLen > 0 ? Math.max(0, nextSlotIndex) : sessionsDone;
    const perWeek = scheduleLen > 0 ? scheduleLen : Math.max(1, program.daysPerWeek || 1);
    const weekNumber = Math.floor(done / perWeek) + 1;
    // Where that week sits in the cycle (a one-week cycle is just "week N").
    const cycleWeeks = cycleWeeksOf(program) ?? 1;
    const pos = cyclePosition(weekNumber, cycleWeeks);
    return { dayNumber: done + 1, daysDone: done, totalDays: 0, pct: 0, finished: false, ongoing: true, weekNumber, cycleWeeks, cycleNumber: pos.cycle, weekInCycle: pos.week };
  }
  // "Keep going": the member finished and chose to carry on. The program no
  // longer ends for them; past its last week getScheduleForWeek already
  // serves the final phase, so only the finish line has to go. Shown the
  // way an ongoing program is: a running week count, no "of Y".
  if (enrollment.keepGoing === true) {
    const done = scheduleLen > 0 ? Math.max(0, nextSlotIndex) : sessionsDone;
    const perWeek = scheduleLen > 0 ? scheduleLen : Math.max(1, program?.daysPerWeek || 1);
    const weekNumber = Math.floor(done / perWeek) + 1;
    return { dayNumber: done + 1, daysDone: done, totalDays: 0, pct: 0, finished: false, ongoing: true, weekNumber, cycleWeeks: 1, cycleNumber: weekNumber, weekInCycle: 1 };
  }
  const totalDays = program && scheduleLen > 0
    ? Math.max(1, program.weeks || 1) * scheduleLen
    : totalSessions;
  const finishedBySessions = totalSessions > 0 && sessionsDone >= totalSessions;
  if (totalDays <= 0) return { dayNumber: 1, daysDone: 0, totalDays: 0, pct: 0, finished: finishedBySessions };
  const rawDone = program && scheduleLen > 0 ? Math.max(0, nextSlotIndex) : sessionsDone;
  const finished = finishedBySessions || rawDone >= totalDays;
  const daysDone = Math.min(finished ? totalDays : rawDone, totalDays);
  return {
    dayNumber: Math.min(rawDone + 1, totalDays),
    daysDone,
    totalDays,
    pct: Math.min(100, Math.round((daysDone / totalDays) * 100)),
    finished,
  };
}

/**
 * How many TRAINING slots fall in [0..lastSlotIndex] inclusive — converts a
 * slot-based progress pointer (which counts rest days too) into an honest
 * "sessions completed" count. Phase-aware for the same reason as above.
 */
export function countTrainingSlotsThrough(program: Program, lastSlotIndex: number): number {
  if (lastSlotIndex < 0) return 0;
  if (!program.schedule?.length && !program.phases?.length) {
    // Flat-exercise programs treat every slot as a training day
    return lastSlotIndex + 1;
  }
  let count = 0;
  for (let i = 0; i <= lastSlotIndex; i++) {
    const day = getProgramDayForDow(program, i);
    if (day && !day.isRest) count++;
  }
  return count;
}

/**
 * Whole days from a 'YYYY-MM-DD' local date string to today, or 0 if the
 * string is missing or unparseable.
 *
 * Both dates are pinned to midday UTC before subtracting. Parsing them at
 * midnight instead makes the difference 23 or 25 hours across a DST change,
 * which floors to the wrong day twice a year — and it would do it on the
 * Sunday morning the clocks go forward, when someone is most likely to be
 * looking at the app wondering why it is behaving oddly.
 */
function daysSince(dateStr: string | undefined, todayStr: string): number {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return 0;
  const [y, m, d] = dateStr.split('-').map(Number);
  const then = Date.UTC(y, m - 1, d, 12);
  if (Number.isNaN(then)) return 0;
  // Today in the viewer's own timezone, read back as a plain calendar date.
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const now = Date.UTC(ty, tm - 1, td, 12);
  if (Number.isNaN(now)) return 0;
  return Math.max(0, Math.round((now - then) / 86_400_000));
}

export interface NextSession {
  /** Absolute slot index of what the card shows — a rest slot when one is next, else the next training slot. */
  index: number;
  day: ProgramDay;
  /** True when the next slot is a rest day. Shown as such; the user skips it explicitly. */
  isRestToday: boolean;
  /** The next TRAINING slot (after any rest slots). Null only for an all-rest schedule. */
  nextTraining: { index: number; day: ProgramDay } | null;
}

/**
 * THE single source of truth for "what should this user do next" — used by
 * the dashboard card, the training list, and the program detail page so
 * they can never disagree.
 *
 *   - Next slot is a training day → that's the next workout.
 *   - Next slot is a rest day → show the rest day, until the calendar says
 *     it has been served. The user can also move past it early with an
 *     explicit "Skip rest day" action (skipRestDay in firestore.ts), which
 *     advances the pointer onto the rest slot.
 *
 * A rest day expires at local midnight, which is the whole point of a rest
 * DAY. Previously this function was deliberately date-free, and the result
 * was a card that read "Rest day" from the moment a workout was finished
 * until the user thought to press Skip — two days, three days, indefinitely.
 * Nobody reads a stale rest card as "you have not pressed the button"; they
 * read it as the app being broken, which is exactly how this was reported.
 *
 * So one rest slot is served per whole local day elapsed since the last
 * completed workout. Finish on Monday with Tuesday scheduled as rest and
 * Tuesday shows rest; on Wednesday the next workout is waiting. Two rest
 * slots in a row take two days. The budget only ever consumes REST slots —
 * a training day is never skipped, however long somebody is away, so being
 * off for a fortnight still resumes exactly where they stopped.
 *
 * `lastWorkoutDate` is 'YYYY-MM-DD' in the user's own locale (written by
 * statsCache), so "midnight" means their midnight. Without it — nobody has
 * trained yet — nothing expires and the rest day waits for the Skip button
 * as before.
 *
 * `today` is the same 'YYYY-MM-DD' for the current local day. Pages pass the
 * value from useLocalDate() so the answer changes when the date does — a
 * PWA left open overnight otherwise rendered once and kept yesterday's rest
 * day on screen indefinitely, which is precisely how "it never resets at
 * midnight" was reported even after the expiry logic above was correct.
 */
export function getNextSession(
  program: Program,
  lastCompletedDayIndex: number,
  lastWorkoutDate?: string,
  today: string = new Date().toLocaleDateString('sv-SE'),
): NextSession | null {
  let start = lastCompletedDayIndex + 1;

  // Whole days since the last workout, minus the rest day that belongs to
  // the day the workout itself was finished on. Trained today → 0 served,
  // the rest card stands. Trained yesterday → the first rest slot is today's
  // and still stands. The day after that, it is spent.
  let restBudget = Math.max(0, daysSince(lastWorkoutDate, today) - 1);
  // Bounded by a week so an all-rest schedule cannot spin, and so a user
  // returning after months lands on the next training slot rather than
  // somewhere arbitrary.
  for (let guard = 0; guard < 7 && restBudget > 0; guard++) {
    const slot = getProgramDayForDow(program, start);
    if (!slot || !slot.isRest) break;
    start++;
    restBudget--;
  }

  const first = getProgramDayForDow(program, start);
  if (!first) return null;

  let nextTraining: NextSession['nextTraining'] = null;
  for (let offset = 0; offset <= 7; offset++) {
    const idx = start + offset;
    const day = getProgramDayForDow(program, idx);
    if (!day) break;
    if (!day.isRest) { nextTraining = { index: idx, day }; break; }
  }

  if (!first.isRest) return { index: start, day: first, isRestToday: false, nextTraining };
  return { index: start, day: first, isRestToday: true, nextTraining };
}

/**
 * The most recent TRAINING slot at or before `lastCompletedDayIndex` — what
 * "Repeat today's workout" should open. After a rest day is skipped the
 * pointer sits on a rest slot, and repeating *that* would open an empty
 * session. Null if nothing has been trained yet.
 */
export function getLastTrainingSlotIndex(program: Program, lastCompletedDayIndex: number): number | null {
  for (let idx = lastCompletedDayIndex; idx >= 0 && idx > lastCompletedDayIndex - 8; idx--) {
    const day = getProgramDayForDow(program, idx);
    if (day && !day.isRest) return idx;
  }
  return null;
}
