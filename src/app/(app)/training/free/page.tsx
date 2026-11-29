'use client';
export const dynamic = 'force-dynamic';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ExerciseListEditor, ExerciseNameList } from '@/components/workout/ExerciseListEditor';
import { useExerciseNames } from '@/lib/useExerciseNames';
import { blankExercise, cleanExercise, type CustomExercise } from '@/lib/customProgram';

const KEY = 'free_workout_last';

/** Free workout: pick today's exercises, then train in the normal session screen. */
export default function FreeWorkoutPage() {
  const router = useRouter();
  const names = useExerciseNames();
  const [list, setList] = useState<CustomExercise[]>([blankExercise()]);
  const [hadLast, setHadLast] = useState(false);

  useEffect(() => {
    try { const raw = localStorage.getItem(KEY); if (raw) { const v = JSON.parse(raw) as CustomExercise[]; if (Array.isArray(v) && v.length) { setList(v); setHadLast(true); } } } catch { /* start blank */ }
  }, []);

  const start = () => {
    const clean = list.map(cleanExercise).filter((e): e is CustomExercise => !!e);
    if (!clean.length) { toast.error('Add at least one exercise with a name.'); return; }
    try { localStorage.setItem(KEY, JSON.stringify(clean)); } catch { /* not essential */ }
    sessionStorage.setItem('free_workout_exercises', JSON.stringify(clean.map((e, i) => ({ id: `free${i}`, ...e }))));
    router.push('/training/session?source=free');
  };

  return (
    <div className="min-h-screen pb-28">
      <Header title="Free workout" showBack />
      <div className="px-4 py-5 space-y-4 max-w-2xl mx-auto">
        <Card className="p-4">
          <p className="text-sm font-bold text-white">Train what you want today</p>
          <p className="text-sm text-text-secondary mt-1">Add your exercises and start. It counts like any workout: streak, XP, history and strength ranks.{hadLast ? ' Your last free workout is filled in to save typing.' : ''}</p>
        </Card>
        <ExerciseNameList id="free-names" names={names} />
        <ExerciseListEditor value={list} onChange={setList} listId="free-names" />
        <Button fullWidth size="lg" onClick={start}>Start workout</Button>
        {hadLast && <button onClick={() => { setList([blankExercise()]); setHadLast(false); }} className="block mx-auto text-xs text-text-tertiary underline">Start from an empty list</button>}
      </div>
    </div>
  );
}
