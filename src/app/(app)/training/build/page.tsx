'use client';
export const dynamic = 'force-dynamic';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import toast from 'react-hot-toast';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ExerciseListEditor, ExerciseNameList } from '@/components/workout/ExerciseListEditor';
import { useExerciseNames } from '@/lib/useExerciseNames';
import { useAuth } from '@/contexts/AuthContext';
import { auth } from '@/lib/firebase';
import { getProgram, invalidateProgramsCache } from '@/lib/firestore';
import { DAY_NAMES, blankWeek, blankExercise, cleanCustomProgram, type CustomDay } from '@/lib/customProgram';

const field = 'mt-1 w-full rounded-xl bg-surface-elevated border border-white/10 px-3 py-2.5 text-sm text-white';

async function api(method: 'POST' | 'DELETE', path: string, body?: unknown) {
  const token = await auth.currentUser?.getIdToken();
  const res = await fetch(path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'Something went wrong');
  return json as { id?: string };
}

/** Build (or edit) your own programme: a weekly plan that repeats for the chosen number of weeks. */
export default function BuildProgramPage() {
  const router = useRouter();
  const editId = useSearchParams().get('id');
  const { user } = useAuth();
  const names = useExerciseNames();
  const [name, setName] = useState('');
  const [weeks, setWeeks] = useState(8);
  const [week, setWeek] = useState<CustomDay[]>(blankWeek);
  const [open, setOpen] = useState(0);
  const [busy, setBusy] = useState('');
  const [loading, setLoading] = useState(!!editId);

  useEffect(() => {
    if (!editId || !user) return;
    getProgram(editId).then((p) => {
      const prog = p as { name?: string; weeks?: number; ownerId?: string; schedule?: CustomDay[] } | null;
      if (!prog || prog.ownerId !== user.uid) { toast.error('Programme not found'); router.replace('/training'); return; }
      setName(prog.name ?? ''); setWeeks(prog.weeks ?? 8);
      setWeek(DAY_NAMES.map((_, i) => { const d = prog.schedule?.[i]; return d ? { label: d.isRest ? '' : d.label, isRest: !!d.isRest, exercises: (d.exercises ?? []).map((e) => ({ name: e.name, sets: Number(e.sets) || 3, reps: Number(e.reps) || 10, restSeconds: Number(e.restSeconds) || 90 })) } : { label: '', isRest: true, exercises: [] }; }));
      setLoading(false);
    }).catch(() => { toast.error('Could not load the programme'); router.replace('/training'); });
  }, [editId, user, router]);

  const setDay = (i: number, patch: Partial<CustomDay>) => setWeek((w) => w.map((d, k) => (k === i ? { ...d, ...patch } : d)));
  const trainingDays = week.filter((d) => !d.isRest).length;

  const save = async () => {
    const { value, problems } = cleanCustomProgram({ name, weeks, schedule: week });
    if (problems.length) { toast.error(problems[0]); return; }
    setBusy('save');
    try {
      const { id } = await api('POST', '/api/programs/custom', { ...value, ...(editId ? { id: editId } : {}) });
      invalidateProgramsCache();
      toast.success(editId ? 'Programme updated' : 'Programme created');
      router.replace(`/training/${id}`);
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(''); }
  };
  const remove = async () => {
    if (!editId || !window.confirm(`Delete "${name}"? Your logged workouts stay in your history.`)) return;
    setBusy('delete');
    try { await api('DELETE', `/api/programs/custom?id=${editId}`); invalidateProgramsCache(); toast.success('Programme deleted'); router.replace('/training'); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(''); }
  };

  return (
    <div className="min-h-screen pb-28">
      <Header title={editId ? 'Edit programme' : 'Build a programme'} showBack />
      <div className="px-4 py-5 space-y-4 max-w-2xl mx-auto">
        {loading ? <div className="h-40 rounded-2xl bg-surface-elevated animate-pulse" /> : (
          <>
            <Card className="p-4">
              <label className="block text-xs text-text-secondary">Programme name<input className={field} value={name} maxLength={60} placeholder="My upper / lower split" onChange={(e) => setName(e.target.value)} /></label>
              <label className="block text-xs text-text-secondary mt-3">How many weeks
                <select className={field} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>{[4, 6, 8, 10, 12, 16, 20, 24].map((n) => <option key={n} value={n}>{n} weeks</option>)}</select>
              </label>
              <p className="text-xs text-text-secondary mt-3">Set up one week below. It repeats every week. {trainingDays} training {trainingDays === 1 ? 'day' : 'days'}, {7 - trainingDays} rest.</p>
            </Card>
            <ExerciseNameList id="build-names" names={names} />
            {week.map((d, i) => (
              <Card key={i} className="p-0 overflow-hidden">
                <button type="button" onClick={() => setOpen(open === i ? -1 : i)} aria-expanded={open === i} className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left">
                  <span className="text-sm font-bold text-white">{DAY_NAMES[i]}</span>
                  <span className={`text-xs ${d.isRest ? 'text-text-tertiary' : 'text-accent font-bold'}`}>{d.isRest ? 'Rest' : `${d.label || 'Workout'} · ${d.exercises.filter((e) => e.name.trim()).length} exercises`}</span>
                </button>
                {open === i && (
                  <div className="px-4 pb-4 space-y-3 border-t border-white/5 pt-3">
                    <div className="flex gap-2" role="group" aria-label={`${DAY_NAMES[i]} type`}>
                      {[['Training day', false], ['Rest day', true]].map(([label, rest]) => (
                        <button key={String(label)} type="button" aria-pressed={d.isRest === rest} onClick={() => setDay(i, { isRest: rest as boolean, exercises: !rest && d.exercises.length === 0 ? [blankExercise()] : d.exercises })}
                          className={`flex-1 py-2 rounded-xl text-xs font-bold border ${d.isRest === rest ? 'bg-accent text-black border-accent' : 'border-white/10 text-text-secondary'}`}>{label}</button>
                      ))}
                    </div>
                    {!d.isRest && (
                      <>
                        <label className="block text-xs text-text-secondary">Workout name (optional)<input className={field} value={d.label} maxLength={30} placeholder="Push day" onChange={(e) => setDay(i, { label: e.target.value })} /></label>
                        <ExerciseListEditor value={d.exercises} onChange={(exercises) => setDay(i, { exercises })} listId="build-names" />
                      </>
                    )}
                  </div>
                )}
              </Card>
            ))}
            <Button fullWidth size="lg" loading={busy === 'save'} onClick={save}>{editId ? 'Save changes' : 'Create programme'}</Button>
            {editId && <Button fullWidth variant="ghost" loading={busy === 'delete'} onClick={remove}>Delete programme</Button>}
            <p className="text-[11px] text-text-tertiary text-center">Only you can see this programme. Once you start it, it is tracked like any other: progress, streak, XP and strength ranks.</p>
          </>
        )}
      </div>
    </div>
  );
}
