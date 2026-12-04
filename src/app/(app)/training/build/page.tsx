'use client';
export const dynamic = 'force-dynamic';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import toast from 'react-hot-toast';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Dumbbell, X, CalendarDays, RefreshCw, Pencil, Plus, CheckCircle2, Loader2 } from 'lucide-react';
import { ExerciseListEditor, ExerciseNameList } from '@/components/workout/ExerciseListEditor';
import { useExerciseNames } from '@/lib/useExerciseNames';
import { useAuth } from '@/contexts/AuthContext';
import { auth } from '@/lib/firebase';
import { getProgram, invalidateProgramsCache, getExerciseVideos } from '@/lib/firestore';
import { exerciseKey } from '@/lib/exerciseName';
import { DAY_NAMES, blankWeek, blankExercise, cleanCustomProgram, MAX_EXERCISES_PER_DAY, type CustomDay } from '@/lib/customProgram';

const field = 'mt-1 w-full rounded-xl bg-surface-elevated border border-white/10 px-3 py-2.5 text-sm text-white';
/** The glowing card Home is built from. */
const GLOW: React.CSSProperties = { border: '1px solid transparent', background: 'var(--hc-card-bg)', boxShadow: '0 0 30px -12px rgb(var(--accent-rgb) / .55), var(--hc-card-shadow)' };
const ROW: React.CSSProperties = { border: '1px solid rgb(var(--accent-rgb) / .22)', background: 'color-mix(in srgb, var(--surface) 88%, rgb(var(--accent-deep-rgb)) 12%)' };
const WEEK_CHOICES = [4, 6, 8, 12];
const REST_CHOICES = [30, 45, 60, 75, 90, 120, 150, 180];
const restLabel = (s: number) => (s < 60 ? `${s}s` : s % 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : s === 60 ? '60s' : `${s / 60} min`);

async function api(method: 'POST' | 'DELETE', path: string, body?: unknown) {
  const token = await auth.currentUser?.getIdToken();
  const res = await fetch(path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'Something went wrong');
  return json as { id?: string };
}

/** Build (or edit) your own program: a weekly plan that repeats for the chosen number of weeks. */
export default function BuildProgramPage() {
  const router = useRouter();
  const editId = useSearchParams().get('id');
  const { user } = useAuth();
  const names = useExerciseNames();
  const [name, setName] = useState('');
  const [weeks, setWeeks] = useState(8);
  const [week, setWeek] = useState<CustomDay[]>(blankWeek);
  const [open, setOpen] = useState(0);
  // The open day starts as a summary; Edit shows the full editor.
  const [editing, setEditing] = useState(false);
  const [thumbs, setThumbs] = useState<Map<string, string>>(new Map());
  const [busy, setBusy] = useState('');
  const [loading, setLoading] = useState(!!editId);

  useEffect(() => {
    if (!editId || !user) return;
    getProgram(editId).then((p) => {
      const prog = p as { name?: string; weeks?: number; ownerId?: string; schedule?: CustomDay[] } | null;
      if (!prog || prog.ownerId !== user.uid) { toast.error('Program not found'); router.replace('/training'); return; }
      setName(prog.name ?? ''); setWeeks(prog.weeks ?? 8);
      setWeek(DAY_NAMES.map((_, i) => { const d = prog.schedule?.[i]; return d ? { label: d.isRest ? '' : d.label, isRest: !!d.isRest, exercises: (d.exercises ?? []).map((e) => ({ name: e.name, sets: Number(e.sets) || 3, reps: Number(e.reps) || 10, restSeconds: Number(e.restSeconds) || 90 })) } : { label: '', isRest: true, exercises: [] }; }));
      setLoading(false);
    }).catch(() => { toast.error('Could not load the program'); router.replace('/training'); });
  }, [editId, user, router]);

  // Library thumbnails by exercise name (and its aliases), for the day list.
  useEffect(() => {
    getExerciseVideos().then((lib) => {
      const m = new Map<string, string>();
      for (const v of lib) if (v.thumbnailUrl) for (const n of [v.name, ...(v.aliases ?? [])]) { const k = exerciseKey(n); if (k && !m.has(k)) m.set(k, v.thumbnailUrl); }
      setThumbs(m);
    }).catch(() => {});
  }, []);

  // One rest time for the whole program. Each exercise still stores its own
  // (the format is unchanged); this shows the most common one and sets all.
  const allExercises = week.flatMap((d) => (d.isRest ? [] : d.exercises));
  const restNow = (() => {
    const c = new Map<number, number>();
    for (const e of allExercises) c.set(e.restSeconds, (c.get(e.restSeconds) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 90;
  })();
  const setRestAll = (sec: number) => setWeek((w) => w.map((d) => ({ ...d, exercises: d.exercises.map((e) => ({ ...e, restSeconds: sec })) })));
  const openDay = (i: number) => { setOpen(open === i ? -1 : i); setEditing(false); };
  const addExercise = (i: number) => {
    const d = week[i];
    if (d.exercises.length >= MAX_EXERCISES_PER_DAY) { toast.error(`Up to ${MAX_EXERCISES_PER_DAY} exercises a day`); return; }
    setDay(i, { isRest: false, exercises: [...d.exercises, { ...blankExercise(), restSeconds: restNow }] });
    setOpen(i); setEditing(true);
  };

  const setDay = (i: number, patch: Partial<CustomDay>) => setWeek((w) => w.map((d, k) => (k === i ? { ...d, ...patch } : d)));
  const trainingDays = week.filter((d) => !d.isRest).length;

  const save = async () => {
    const { value, problems } = cleanCustomProgram({ name, weeks, schedule: week });
    if (problems.length) { toast.error(problems[0]); return; }
    setBusy('save');
    try {
      const { id } = await api('POST', '/api/programs/custom', { ...value, ...(editId ? { id: editId } : {}) });
      invalidateProgramsCache();
      toast.success(editId ? 'Program updated' : 'Program created');
      router.replace(`/training/${id}`);
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(''); }
  };
  const remove = async () => {
    if (!editId || !window.confirm(`Delete "${name}"? Your logged workouts stay in your history.`)) return;
    setBusy('delete');
    try { await api('DELETE', `/api/programs/custom?id=${editId}`); invalidateProgramsCache(); toast.success('Program deleted'); router.replace('/training'); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(''); }
  };

  const weekChoices = WEEK_CHOICES.includes(weeks) ? WEEK_CHOICES : [...WEEK_CHOICES, weeks].sort((x, y) => x - y);
  const restChoices = REST_CHOICES.includes(restNow) ? REST_CHOICES : [...REST_CHOICES, restNow].sort((x, y) => x - y);

  return (
    <div className="min-h-screen pb-28">
      <div className="px-4 pt-[calc(env(safe-area-inset-top)+12px)] max-w-2xl mx-auto flex items-center gap-3">
        <Link href="/training" aria-label="Back" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 text-white" style={ROW}><ChevronLeft className="w-5 h-5" /></Link>
        <div className="min-w-0">
          <h1 className="text-[22px] font-black text-white leading-tight">{editId ? 'Edit Workout' : 'Workout Builder'}</h1>
          <p className="text-[13px] text-text-secondary">Create your workout in seconds</p>
        </div>
      </div>
      <div className="px-4 py-4 space-y-3 max-w-2xl mx-auto">
        {loading ? <div className="h-40 rounded-[22px] bg-surface-elevated animate-pulse" /> : (
          <>
            {/* Program settings */}
            <div className="rounded-[22px] p-4 space-y-4" style={GLOW}>
              <div className="flex items-center gap-3">
                <span className="w-14 h-14 rounded-full flex items-center justify-center flex-shrink-0 text-accent" style={{ border: '1.5px solid rgb(var(--accent-rgb) / .55)', background: 'rgb(var(--accent-rgb) / .10)' }}><Dumbbell className="w-6 h-6" /></span>
                <label className="flex-1 min-w-0 block text-xs text-text-secondary">Program name
                  <span className="relative block mt-1">
                    <input className="w-full rounded-full bg-surface-elevated border border-white/15 pl-4 pr-10 py-2.5 text-[15px] text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/60" value={name} maxLength={60} placeholder="My upper / lower split" onChange={(e) => setName(e.target.value)} />
                    {name && <button type="button" onClick={() => setName('')} aria-label="Clear name" className="absolute inset-y-0 right-0 w-10 flex items-center justify-center text-text-tertiary hover:text-white"><X className="w-4 h-4" /></button>}
                  </span>
                </label>
              </div>
              <div className="flex items-end gap-3">
                <div className="flex-1 min-w-0">
                  <p className="flex items-center gap-1.5 text-xs text-text-secondary mb-1.5"><CalendarDays className="w-4 h-4 text-accent" /> How many weeks?</p>
                  <div className="flex rounded-full p-1 bg-surface-elevated border border-white/10" role="radiogroup" aria-label="Weeks">
                    {weekChoices.map((n) => (
                      <button key={n} type="button" role="radio" aria-checked={weeks === n} onClick={() => setWeeks(n)}
                        className={`flex-1 h-9 rounded-full text-sm font-bold transition-colors ${weeks === n ? 'bg-gradient-accent text-black shadow-glow-sm' : 'text-text-secondary'}`}>{n}</button>
                    ))}
                  </div>
                </div>
                <label className="w-[120px] flex-shrink-0 block">
                  <span className="flex items-center gap-1.5 text-xs text-text-secondary mb-1.5"><RefreshCw className="w-4 h-4 text-accent" /> Rest</span>
                  <select value={restNow} onChange={(e) => setRestAll(Number(e.target.value))} disabled={allExercises.length === 0} aria-label="Rest between sets, for every exercise"
                    className="w-full h-11 rounded-full bg-surface-elevated border border-white/10 px-4 text-sm font-bold text-white disabled:opacity-50">
                    {restChoices.map((r) => <option key={r} value={r}>{restLabel(r)}</option>)}
                  </select>
                </label>
              </div>
              <p className="text-[11px] text-text-tertiary">One week, repeated every week · {trainingDays} training {trainingDays === 1 ? 'day' : 'days'}, {7 - trainingDays} rest</p>
            </div>

            <ExerciseNameList id="build-names" names={names} />

            {week.map((d, i) => {
              const done = d.exercises.filter((e) => e.name.trim());
              const summary = d.isRest ? 'Rest Day' : `${d.label || 'Workout'} · ${done.length} ${done.length === 1 ? 'exercise' : 'exercises'}`;
              const isOpen = open === i;
              const badge = (
                <span className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-black flex-shrink-0 ${isOpen ? 'bg-gradient-accent text-black shadow-glow-sm' : 'text-accent'}`}
                  style={isOpen ? undefined : { border: '1.5px solid rgb(var(--accent-rgb) / .6)' }}>{i + 1}</span>
              );
              if (!isOpen) {
                return (
                  <button key={i} type="button" onClick={() => openDay(i)} aria-expanded={false}
                    className="w-full flex items-center gap-3 px-3.5 py-3 rounded-[18px] text-left active:scale-[.99] transition-transform" style={ROW}>
                    {badge}
                    <span className="w-24 text-[15px] font-bold text-white flex-shrink-0">{DAY_NAMES[i]}</span>
                    <span className={`flex-1 min-w-0 truncate text-[13px] ${d.isRest ? 'text-text-tertiary' : 'text-text-secondary'}`}>{summary}</span>
                    <ChevronRight className="w-4 h-4 text-text-tertiary flex-shrink-0" />
                  </button>
                );
              }
              return (
                <div key={i} className="rounded-[22px] overflow-hidden" style={GLOW}>
                  <div className="flex items-center gap-3 px-3.5 py-3">
                    <button type="button" onClick={() => openDay(i)} aria-expanded className="flex items-center gap-3 flex-1 min-w-0 text-left">
                      {badge}
                      <span className="min-w-0">
                        <span className="block text-[17px] font-black text-white leading-tight">{DAY_NAMES[i]}</span>
                        <span className="block text-xs text-text-secondary truncate">{summary}</span>
                      </span>
                    </button>
                    <button type="button" onClick={() => setEditing((v) => !v)} aria-pressed={editing}
                      className="flex items-center gap-1.5 px-3 h-9 rounded-full text-[13px] font-bold text-accent flex-shrink-0" style={{ border: '1px solid rgb(var(--accent-rgb) / .5)' }}>
                      {editing ? 'Done' : <><Pencil className="w-3.5 h-3.5" /> Edit <ChevronRight className="w-3.5 h-3.5" /></>}
                    </button>
                  </div>
                  <div className="px-3.5 pb-3.5 pt-1 border-t border-white/5 space-y-2.5">
                    {editing ? (
                      <>
                        <div className="flex gap-2 pt-2" role="group" aria-label={`${DAY_NAMES[i]} type`}>
                          {[['Training day', false], ['Rest day', true]].map(([label, rest]) => (
                            <button key={String(label)} type="button" aria-pressed={d.isRest === rest} onClick={() => setDay(i, { isRest: rest as boolean, exercises: !rest && d.exercises.length === 0 ? [{ ...blankExercise(), restSeconds: restNow }] : d.exercises })}
                              className={`flex-1 py-2 rounded-xl text-xs font-bold border ${d.isRest === rest ? 'bg-accent text-black border-accent' : 'border-white/10 text-text-secondary'}`}>{label}</button>
                          ))}
                        </div>
                        {!d.isRest && (
                          <>
                            <label className="block text-xs text-text-secondary">Workout name (optional)<input className={field} value={d.label} maxLength={30} placeholder="Push day" onChange={(e) => setDay(i, { label: e.target.value })} /></label>
                            <ExerciseListEditor value={d.exercises} onChange={(exercises) => setDay(i, { exercises })} listId="build-names" />
                          </>
                        )}
                      </>
                    ) : d.isRest ? (
                      <p className="text-sm text-text-tertiary pt-2">Rest day. Tap Edit to make it a training day.</p>
                    ) : (
                      done.map((e, k) => {
                        const t = thumbs.get(exerciseKey(e.name));
                        return (
                          <div key={k} className="flex items-center gap-3 py-1.5 border-b border-white/5 last:border-0">
                            <span className="w-14 h-10 rounded-lg overflow-hidden flex-shrink-0 flex items-center justify-center bg-surface-elevated border border-white/10">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              {t ? <img src={t} alt="" loading="lazy" className="w-full h-full object-cover" /> : <Dumbbell className="w-4 h-4 text-text-tertiary" />}
                            </span>
                            <span className="flex-1 min-w-0 truncate text-sm font-semibold text-white">{e.name}</span>
                            <span className="px-3 py-1.5 rounded-full text-[13px] font-bold text-white tabular-nums bg-surface-elevated flex-shrink-0">{e.sets} × {e.reps}</span>
                          </div>
                        );
                      })
                    )}
                    <button type="button" onClick={() => addExercise(i)}
                      className="w-full h-11 rounded-full flex items-center justify-center gap-2 text-sm font-bold text-accent" style={{ border: '1px solid rgb(var(--accent-rgb) / .35)', background: 'rgb(var(--accent-rgb) / .06)' }}>
                      <Plus className="w-4 h-4" /> Add Exercise
                    </button>
                  </div>
                </div>
              );
            })}

            <button type="button" onClick={save} disabled={!!busy}
              className="w-full h-14 rounded-full ws-cta font-black text-[17px] flex items-center justify-center gap-2 disabled:opacity-60">
              {busy === 'save' ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle2 className="w-5 h-5" />}
              {editId ? 'Save Changes' : 'Save Workout'}
            </button>
            {editId && (
              <button type="button" onClick={remove} disabled={!!busy} className="w-full h-11 text-sm font-semibold text-text-tertiary hover:text-danger disabled:opacity-60">
                {busy === 'delete' ? 'Deleting…' : 'Delete program'}
              </button>
            )}
            <p className="text-[11px] text-text-tertiary text-center">Only you can see this program. Once you start it, it is tracked like any other: progress, streak, XP and strength ranks.</p>
          </>
        )}
      </div>
    </div>
  );
}
