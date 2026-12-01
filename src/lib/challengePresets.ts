/**
 * Seven ready-made daily challenges, added from Admin → Challenges with
 * one tap. They arrive as drafts so nothing reaches members until the
 * admin sets each one live. Edit any of them like a hand-made challenge.
 */
import type { ChallengeInput } from './challenges';
import type { ChallengeTask } from '@/types';

type Preset = Omit<ChallengeInput, 'media' | 'status' | 'resultType' | 'kind'>;
const t = (id: string, title: string, color: ChallengeTask['color'], unit: ChallengeTask['unit'] = 'check', range?: [number, number, number, number]): ChallengeTask =>
  ({ id, title, color, unit, ...(range ? { startMin: range[0], startMax: range[1], endMin: range[2], endMax: range[3] } : {}) });

// One thing a day, every one of them. Simple enough to start tonight,
// long enough to mean something.
const PRESETS: Preset[] = [
  {
    title: '100 Push-Ups a Day', category: 'Upper body', difficulty: 'hard', xpReward: 1500,
    brief: '100 push-ups every day for 75 days. That is 7,500 by the end.',
    rules: '100 push-ups a day, in as many sets as you need. Chest to a fist from the floor, arms locked out at the top.\nKnees down is fine if that is where you are. Just be honest about it.\nThree rest passes for the days life gets in the way.',
    levels: true, days: 75, restPasses: 3, taskMode: 'all',
    pack: { color: 'gold', big: '100', mid: 'push-ups a day', small: '75-day pack' },
    tasks: [t('pu', 'Push-ups', 'gold', 'reps', [100, 100, 100, 100])],
  },
  {
    title: '75 Cold', category: 'Discipline', difficulty: 'brutal', xpReward: 1500,
    brief: 'A cold shower or an ice bath every day for 75 days. Two minutes. No warm water to finish.',
    rules: 'Every day: at least two minutes in cold water. A cold shower counts, an ice bath counts, a lake counts.\nCold from start to finish of those two minutes. No easing in with warm.\nNo rest passes: miss a day and you start again from day 1.',
    days: 75, restPasses: 0, taskMode: 'all',
    pack: { color: 'blue', big: '75', mid: 'Cold', small: 'Challenge pack' },
    tasks: [t('cold', 'Cold water', 'blue', 'minutes', [2, 2, 2, 2])],
  },
  {
    title: '30-Day Plank', category: 'Core', difficulty: 'standard', xpReward: 500,
    brief: 'One plank a day for 30 days. It starts at half a minute and ends near five.',
    rules: 'One plank a day. Elbows under shoulders, body in a straight line, no sagging hips.\nThe hold gets longer every day. If you drop, rest ten seconds and finish the time.\nTwo rest passes.',
    levels: true, days: 30, restPasses: 2, taskMode: 'all',
    pack: { color: 'teal', big: '30-day', mid: 'plank', small: 'Challenge pack' },
    tasks: [t('pl', 'Plank', 'teal', 'seconds', [30, 45, 240, 300])],
  },
  {
    title: '10K Steps', category: 'Conditioning', difficulty: 'standard', xpReward: 500,
    brief: '10,000 steps every day for 30 days. The simplest habit that changes the most.',
    rules: 'Hit 10,000 steps before midnight, every day. Any steps count: walks, runs, the school run.\nCheck your phone or watch, then mark the day done.\nTwo rest passes.',
    days: 30, restPasses: 2, taskMode: 'all',
    pack: { color: 'green', big: '10K', mid: 'steps a day', small: '30-day pack' },
    tasks: [t('st', '10,000 steps', 'green')],
  },
  {
    title: 'Squat 90', category: 'Legs', difficulty: 'hard', xpReward: 1500,
    brief: 'Bodyweight squats every day for 90 days. 50 on day one, 150 by the end.',
    rules: 'Bodyweight squats, hips below knees, heels down. Split them into sets however you like.\nThe number climbs a little every day.\nFive rest passes over the 90 days.',
    levels: true, days: 90, restPasses: 5, taskMode: 'all',
    pack: { color: 'red', big: 'Squat', mid: '90', small: 'Challenge pack' },
    tasks: [t('sq', 'Squats', 'red', 'reps', [50, 60, 140, 160])],
  },
  {
    title: '30-Day Abs', category: 'Core', difficulty: 'standard', xpReward: 500,
    brief: 'One ab pack a day for 30 days. Pick it or spin for it.',
    rules: 'Four packs. Do any one each day: pick the one you want or spin and take what you get.\nThe numbers climb through the month.\nThree rest passes.',
    levels: true, days: 30, restPasses: 3, taskMode: 'pick',
    pack: { color: 'purple', big: '30-day', mid: 'abs', small: 'Challenge pack' },
    tasks: [t('su', 'Sit-ups', 'gold', 'reps', [20, 40, 60, 100]), t('lr', 'Leg raises', 'red', 'reps', [10, 20, 30, 50]), t('mc', 'Mountain climbers', 'purple', 'reps', [30, 50, 80, 120]), t('pk', 'Plank', 'teal', 'seconds', [30, 45, 120, 180])],
  },
  {
    title: 'Full Body 30', category: 'Full body', difficulty: 'hard', xpReward: 800,
    brief: 'One pack a day for 30 days, and a different one every day. You never do the same thing twice in a row.',
    rules: 'Each day has its own pack: push-ups, then squats, then sit-ups, lunges, burpees and a plank, round and round.\nRip the pack, do the number, mark it done. The numbers climb as the month goes on.\nTwo rest passes.',
    levels: true, days: 30, restPasses: 2, taskMode: 'rotate',
    pack: { color: 'steel', big: 'Full body', mid: '30', small: 'Challenge pack' },
    tasks: [
      t('pu', 'Push-ups', 'gold', 'reps', [20, 40, 60, 100]), t('sq', 'Squats', 'blue', 'reps', [30, 50, 80, 120]), t('su', 'Sit-ups', 'green', 'reps', [20, 40, 60, 100]),
      t('lu', 'Lunges', 'red', 'reps', [20, 40, 60, 100]), t('bu', 'Burpees', 'purple', 'reps', [10, 20, 30, 50]), t('pl', 'Plank', 'teal', 'seconds', [30, 60, 120, 180]),
    ],
  },
];

/** The starter challenges as drafts, ready for createChallenge. */
export const CHALLENGE_PRESETS: ChallengeInput[] = PRESETS.map((p) => ({ ...p, kind: 'daily', resultType: 'done', media: [], status: 'draft', requireReview: false }));
