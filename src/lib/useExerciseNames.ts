'use client';
import { useEffect, useState } from 'react';
import { getExerciseVideos } from '@/lib/firestore';

const RANKED = ['Bench Press', 'Squat', 'Deadlift', 'Overhead Press', 'Barbell Row', 'Pull-Up', 'Chin-Up', 'Dip', 'Push-Up'];

/** Exercise names to suggest while typing: the ranked lifts first, then the video library. */
export function useExerciseNames(): string[] {
  const [names, setNames] = useState<string[]>(RANKED);
  useEffect(() => {
    getExerciseVideos().then((v) => setNames(Array.from(new Set([...RANKED, ...v.map((x) => x.name).filter(Boolean).sort()])))).catch(() => {});
  }, []);
  return names;
}
