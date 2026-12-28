'use client';
export const dynamic = 'force-dynamic';

import { useEffect, useMemo, useState } from 'react';
import { Reorder, useDragControls } from 'framer-motion';
import { useRouter, useSearchParams } from 'next/navigation';
import toast from 'react-hot-toast';
import Link from 'next/link';
import { Header } from '@/components/layout/Header';
import { ChevronLeft, ChevronRight, Dumbbell, X, CalendarDays, RefreshCw, Pencil, Plus, CheckCircle2, Loader2, Play, GripVertical } from 'lucide-react';
import { ExerciseDemo, stillClass } from '@/components/workout/ExerciseDemo';
import { withHouseSwaps } from '@/lib/houseSwaps';
import { libraryFinder } from '@/lib/demo3d/key';
import { ExercisePicker } from '@/components/workout/ExercisePicker';
import { AiProgramWizard, StepBar, MEDICAL_NOTE } from '@/components/workout/AiProgramWizard';
import { describeAnswers } from '@/lib/aiProgram';
import type { BuildAnswers } from '@/lib/aiProgram';
import type { ExerciseVideo, Program } from '@/types';
import { ExerciseListEditor, ExerciseNameList } from '@/components/workout/ExerciseListEditor';
import { useExerciseNames } from '@/lib/useExerciseNames';
import { useAuth } from '@/contexts/AuthContext';
import { auth } from '@/lib/firebase';
import { getProgram, invalidateProgramsCache, getExerciseVideos } from '@/lib/firestore';
import { exerciseKey } from '@/lib/exerciseName';
import { DAY_NAMES, blankWeek, blankExercise, cleanCustomProgram, repsText, readReps, MAX_EXERCISES_PER_DAY, type CustomDay, type CustomExercise } from '@/lib/customProgram';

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
  const { user, profile } = useAuth();
  // A new program starts with the AI's questions; editing one goes straight to the week.
  // ask (screens 1-4) → review (screen 5) → saved. "edit" is the full editor,
  // reached from the review ("Customise") or by opening a saved program.
  const [phase, setPhase] = useState<'ask' | 'review' | 'edit' | 'saved'>(editId ? 'edit' : 'ask');
  const [step, setStep] = useState(0);
  const [built, setBuilt] = useState<BuildAnswers | null>(null);
  // The answers survive going back from the review, so nothing is re-picked.
  const [lastAnswers, setLastAnswers] = useState<BuildAnswers | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const names = useExerciseNames();
  const [name, setName] = useState('');
  const [weeks, setWeeks] = useState(8);
  // No end date: the week repeats and the weights keep progressing.
  const [ongoing, setOngoing] = useState(false);
  const [week, setWeek] = useState<CustomDay[]>(blankWeek);
  const [open, setOpen] = useState(0);
  // The open day starts as a summary; Edit shows the full editor.
  const [editing, setEditing] = useState(false);
  const [library, setLibrary] = useState<ExerciseVideo[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(true);
  /** The day the exercise library is open for, or null. */
  const [pickFor, setPickFor] = useState<number | null>(null);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState('');
  const [loading, setLoading] = useState(!!editId);

  useEffect(() => {
    if (!editId || !user) return;
    getProgram(editId).then((p) => {
      const prog = (p && withHouseSwaps(p as unknown as Program)) as { name?: string; weeks?: number; ongoing?: boolean; ownerId?: string; schedule?: CustomDay[] } | null;
      if (!prog || prog.ownerId !== user.uid) { toast.error('Program not found'); router.replace('/training'); return; }
      setName(prog.name ?? ''); setOngoing(prog.ongoing === true); setWeeks(prog.ongoing === true ? 8 : (prog.weeks ?? 8));
      setWeek(DAY_NAMES.map((_, i) => { const d = prog.schedule?.[i]; return d ? { label: d.isRest ? '' : d.label, isRest: !!d.isRest, exercises: (d.exercises ?? []).map((e) => ({ name: e.name, sets: Number(e.sets) || 3, ...readReps(e.reps), restSeconds: Number(e.restSeconds) || 90 })) } : { label: '', isRest: true, exercises: [] }; }));
      setLoading(false);
    }).catch(() => { toast.error('Could not load the program'); router.replace('/training'); });
  }, [editId, user, router]);

  // The exercise library: the picker's content, and the pictures in the day list.
  useEffect(() => {
    let alive = true;
    // A read that never answers (no signal in the gym) must not leave the
    // picker on its placeholders: after eight seconds it shows what it has,
    // and a name can still be typed in.
    const giveUp = setTimeout(() => { if (alive) setLibraryLoading(false); }, 8000);
    getExerciseVideos().then((v) => { if (alive) setLibrary(v); }).catch(() => {}).finally(() => { clearTimeout(giveUp); if (alive) setLibraryLoading(false); });
    return () => { alive = false; clearTimeout(giveUp); };
  }, []);
  // Each exercise's demo from the library, by name and alias: the still for
  // the row and the clip that plays when the row's picture is tapped.
  const demos = useMemo(() => {
    const find = libraryFinder(library.filter((v) => v.thumbnailUrl || v.videoUrl));
    return (name: string): Demo | undefined => { const v = find(name); return v && { name: v.name, thumb: v.thumbnailUrl || undefined, video: v.videoUrl || undefined }; };
  }, [library]);
  const [demo, setDemo] = useState<Demo | null>(null);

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
  // Add Exercise opens the library; each pick lands on the day at once.
  const addExercise = (i: number) => {
    if (week[i].exercises.filter((e) => e.name.trim()).length >= MAX_EXERCISES_PER_DAY) { toast.error(`Up to ${MAX_EXERCISES_PER_DAY} exercises a day`); return; }
    setPickFor(i);
  };
  const pickExercise = (exerciseName: string) => {
    if (pickFor === null) return;
    const kept = week[pickFor].exercises.filter((e) => e.name.trim());
    if (kept.length >= MAX_EXERCISES_PER_DAY) { toast.error(`Up to ${MAX_EXERCISES_PER_DAY} exercises a day`); return; }
    setDay(pickFor, { isRest: false, exercises: [...kept, { ...blankExercise(), name: exerciseName, restSeconds: restNow }] });
    toast.success(`${exerciseName} added to ${DAY_NAMES[pickFor]}`, { duration: 1500 });
  };

  // What the member already told us in onboarding, as the wizard's starting answers.
  const defaults: Partial<BuildAnswers> = {
    goal: profile?.fitnessGoal === 'military-prep' ? 'endurance' : profile?.fitnessGoal === 'recomposition' ? 'lose-fat' : profile?.fitnessGoal,
    experience: profile?.experience,
    daysPerWeek: (profile as { trainingDays?: number } | null)?.trainingDays,
    kit: profile?.equipment === 'home' ? ['dumbbells', 'barbell'] : profile?.equipment === 'minimal' ? ['bodyweight'] : profile?.equipment === 'full-gym' ? ['dumbbells', 'barbell', 'machines'] : undefined,
  };
  // Sign-up answers are used, not asked again: the questions start at "how do you want to train",
  // and equipment is passed over, unless the member taps Change (askAll).
  const known = { goal: !!defaults.goal, kit: !!defaults.kit };
  const [askAll, setAskAll] = useState(false);
  const [jumped, setJumped] = useState(false);
  useEffect(() => {
    if (jumped || editId || phase !== 'ask' || !known.goal) return;
    setJumped(true); if (step === 0) setStep(1);
  }, [jumped, editId, phase, known.goal, step]);
  const stepBack = !askAll && step === 3 && known.kit ? 1 : step - 1;
  const firstStep = !askAll && known.goal ? 1 : 0;
  const onBuilt = (program: { name: string; weeks: number; schedule: CustomDay[] }, answers: BuildAnswers) => {
    setName(program.name); setWeeks(program.weeks);
    setWeek(DAY_NAMES.map((_, i) => { const d = program.schedule[i]; return d && !d.isRest ? { label: d.label, isRest: false, exercises: d.exercises } : { label: '', isRest: true, exercises: [] }; }));
    setOpen(Math.max(0, program.schedule.findIndex((d) => !d.isRest)));
    setEditing(false); setBuilt(answers); setLastAnswers(answers); setPhase('review');
    window.scrollTo({ top: 0 });
  };

  /** Back to the workout already built, from the questions. */
  const backToPlan = () => { setPhase('review'); window.scrollTo({ top: 0 }); };
  const setDay = (i: number, patch: Partial<CustomDay>) => setWeek((w) => w.map((d, k) => (k === i ? { ...d, ...patch } : d)));
  const trainingDays = week.filter((d) => !d.isRest).length;

  const save = async () => {
    const { value, problems } = cleanCustomProgram({ name, weeks, schedule: week, ongoing });
    if (problems.length) { toast.error(problems[0]); return; }
    setBusy('save');
    try {
      const { id } = await api('POST', '/api/programs/custom', { ...value, ...(editId ? { id: editId } : {}) });
      invalidateProgramsCache();
      if (editId) { toast.success('Program updated'); router.replace(`/training/${id}`); return; }
      setSavedId(id ?? null); setPhase('saved'); window.scrollTo({ top: 0 });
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
      {/* The app's own header, as on every other screen. */}
      <Header title={editId ? 'Edit Workout' : 'Workout Builder'} showBack onBack={phase === 'ask' && step > firstStep ? () => setStep(stepBack) : phase === 'ask' && built ? backToPlan : phase === 'review' ? () => { setPhase('ask'); setStep(3); } : phase === 'edit' && built ? () => setPhase('review') : undefined} />
      <div className="px-4 py-3 space-y-2 max-w-2xl mx-auto">
        {/* After "Change my answers" the workout already built is still here, unsaved: one tap returns to it. */}
        {!loading && phase === 'ask' && built && (
          <button type="button" onClick={backToPlan} data-testid="back-to-plan" className="w-full flex items-center gap-2 px-4 min-h-[48px] py-2 rounded-2xl text-left" style={ROW}>
            <ChevronLeft className="w-4 h-4 text-accent flex-shrink-0" />
            <span className="flex-1 min-w-0"><span className="block text-[14px] font-bold text-white truncate">Back to {name || 'your workout'}</span><span className="block text-[11px] text-text-secondary">Not saved yet. It stays here until you create a new one.</span></span>
          </button>
        )}
        {loading ? <div className="h-40 rounded-[22px] bg-surface-elevated animate-pulse" /> : phase === 'ask' ? (
          <AiProgramWizard defaults={defaults} initial={lastAnswers} known={known} askAll={askAll} onAskAll={() => setAskAll(true)} step={step} onStep={(n) => { setStep(n); window.scrollTo({ top: 0 }); }} onBuilt={onBuilt} />
        ) : phase === 'review' && built ? (
          <PlanReview name={name} answers={built} week={week} weeks={weeks} ongoing={ongoing} demos={demos} onDemo={setDemo} busy={busy === 'save'}
            onSave={save} onCustomise={() => setPhase('edit')} onChange={() => { setPhase('ask'); setStep(0); }} />
        ) : phase === 'saved' ? (
          <SavedCard name={name} id={savedId} />
        ) : (
          <>
            <div className="flex items-center gap-2">
              <p className="flex-1 min-w-0 text-[13px] text-text-secondary">{built ? 'Built from your answers. Check it, change anything, then save.' : 'Change anything, then save.'}</p>
              <button type="button" onClick={() => setPreview(true)} className="flex items-center gap-1.5 px-3.5 h-9 rounded-full text-[13px] font-bold text-accent flex-shrink-0" style={{ border: '1px solid rgb(var(--accent-rgb) / .55)' }}>
                <Play className="w-3.5 h-3.5" fill="currentColor" /> Preview
              </button>
            </div>
            {/* Program settings */}
            <div className="rounded-[22px] p-3.5 space-y-3" style={GLOW}>
              <div className="flex items-center gap-3">
                <span className="w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0 text-accent" style={{ border: '1.5px solid rgb(var(--accent-rgb) / .55)', background: 'rgb(var(--accent-rgb) / .10)' }}><Dumbbell className="w-6 h-6" /></span>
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
                      <button key={n} type="button" role="radio" aria-checked={!ongoing && weeks === n} onClick={() => { setWeeks(n); setOngoing(false); }}
                        className={`flex-1 h-9 rounded-full text-sm font-bold transition-colors ${!ongoing && weeks === n ? 'bg-gradient-accent text-black shadow-glow-sm' : 'text-text-secondary'}`}>{n}</button>
                    ))}
                    {/* No end: the same week for as long as they train, weights going up. */}
                    <button type="button" role="radio" aria-checked={ongoing} aria-label="No end date" onClick={() => setOngoing(true)}
                      className={`flex-1 h-9 rounded-full text-sm font-bold transition-colors ${ongoing ? 'bg-gradient-accent text-black shadow-glow-sm' : 'text-text-secondary'}`}>∞</button>
                  </div>
                </div>
                <label className="w-[128px] flex-shrink-0 block">
                  <span className="flex items-center gap-1.5 text-xs text-text-secondary mb-1.5 leading-tight"><RefreshCw className="w-4 h-4 text-accent flex-shrink-0" /> Rest between sets</span>
                  <select value={restNow} onChange={(e) => setRestAll(Number(e.target.value))} disabled={allExercises.length === 0} aria-label="Rest between sets, for every exercise"
                    className="w-full h-11 rounded-full bg-surface-elevated border border-white/10 px-4 text-sm font-bold text-white disabled:opacity-50">
                    {restChoices.map((r) => <option key={r} value={r}>{restLabel(r)}</option>)}
                  </select>
                </label>
              </div>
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
                    className="w-full flex items-center gap-3 px-3.5 h-[46px] rounded-full text-left active:scale-[.99] transition-transform" style={ROW}>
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
                      <Reorder.Group axis="y" values={done} onReorder={(next) => setDay(i, { exercises: next as CustomExercise[] })} className="pt-1">
                        {done.map((e) => <ExerciseRow key={keyOf(e)} exercise={e} demo={demos(e.name)} onDemo={setDemo} />)}
                      </Reorder.Group>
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
            {built && (
              <p className="text-[11px] leading-relaxed text-text-tertiary text-center">
                Built by AI from our exercise library{built.avoidAreas.length > 0 ? ', leaving out the areas you flagged' : ''}. {MEDICAL_NOTE}{' '}
                <button type="button" onClick={() => setPhase('review')} className="font-bold text-accent underline underline-offset-2">Back to the summary</button>
              </p>
            )}
            <p className="text-[11px] text-text-tertiary text-center">{ongoing ? 'One week, repeated with no end date' : `One week, repeated for ${weeks} weeks`} · {trainingDays} training {trainingDays === 1 ? 'day' : 'days'}, {7 - trainingDays} rest · only you can see it</p>
          </>
        )}
      </div>

      <ExercisePicker
        open={pickFor !== null}
        library={library}
        loading={libraryLoading}
        added={pickFor === null ? [] : week[pickFor].exercises.map((e) => e.name)}
        dayName={pickFor === null ? '' : DAY_NAMES[pickFor]}
        onAdd={pickExercise}
        onClose={() => setPickFor(null)}
      />

      {preview && <ProgramPreview name={name} weeks={weeks} ongoing={ongoing} week={week} demos={demos} onDemo={setDemo} onClose={() => setPreview(false)} />}
      {demo && <DemoOverlay demo={demo} onClose={() => setDemo(null)} />}
    </div>
  );
}

/** Screen 5: the plan in one card, every training day's exercises, and Save. */
function PlanReview({ name, answers, week, weeks, ongoing, demos, onDemo, busy, onSave, onCustomise, onChange }: {
  name: string; answers: BuildAnswers; week: CustomDay[]; weeks: number; ongoing?: boolean; demos: DemoFinder; onDemo: (d: Demo) => void;
  busy: boolean; onSave: () => void; onCustomise: () => void; onChange: () => void;
}) {
  const d = describeAnswers(answers);
  const days = week.map((day, i) => ({ day, i })).filter(({ day }) => !day.isRest);
  const allNames = [...new Set(days.flatMap(({ day }) => day.exercises.map((e) => e.name)))];
  const hero = allNames.map((n) => demos(n)).find((x) => x?.thumb || x?.video);
  return (
    <div className="space-y-3">
      <StepBar step={5} />
      <div className="rounded-[24px] p-4" style={GLOW}>
        <h2 className="text-[22px] font-black text-white leading-tight">Review your plan</h2>
        <p className="text-[14px] text-text-secondary mt-1">You’re all set! Here’s your workout plan.</p>

        <div className="mt-4 rounded-2xl p-3 flex gap-3" style={ROW}>
          <span className="w-[88px] h-[88px] rounded-xl overflow-hidden flex-shrink-0 relative flex items-center justify-center bg-surface-elevated border border-white/10">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {hero?.thumb ? <img src={hero.thumb} alt="" className={`${stillClass(hero.thumb)} absolute inset-0 w-full h-full object-cover`} />
              : hero?.video ? <video src={`${hero.video}#t=0.1`} preload="metadata" muted playsInline className="absolute inset-0 w-full h-full object-cover" />
              : <Dumbbell className="w-8 h-8 text-accent" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[17px] font-black text-white leading-tight">{name}</p>
            <p className="text-[12px] text-text-secondary mt-1">{d.minutes} · {d.intensity} · {d.days}</p>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {[d.goal, d.style, ongoing ? 'Ongoing' : `${weeks} weeks`].map((t) => <span key={t} className="px-2 py-0.5 rounded-full text-[11px] font-semibold text-accent" style={{ border: '1px solid rgb(var(--accent-rgb) / .4)' }}>{t}</span>)}
            </div>
            <p className="text-[11px] text-text-tertiary mt-1.5 truncate">Equipment: {d.kit}</p>
          </div>
        </div>

        <p className="text-[13px] font-bold text-white mt-4">Exercises include:</p>
        <div className="flex flex-wrap gap-1.5 mt-2">
          {allNames.slice(0, 6).map((n) => <span key={n} className="px-2.5 py-1 rounded-full text-[12px] font-semibold text-white bg-surface-elevated border border-white/10">{n}</span>)}
          {allNames.length > 6 && <span className="px-2.5 py-1 rounded-full text-[12px] font-semibold text-text-secondary bg-surface-elevated border border-white/10">+{allNames.length - 6} more</span>}
        </div>
      </div>

      {days.map(({ day, i }) => (
        <div key={i} className="rounded-[20px] p-3.5" style={GLOW}>
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-[15px] font-black text-white">{DAY_NAMES[i]}</p>
            <p className="text-xs font-bold text-accent truncate">{day.label}</p>
          </div>
          <ul className="mt-2">
            {day.exercises.map((e, k) => (
              <li key={k} className="flex items-center gap-3 py-1.5 border-b border-white/5 last:border-0">
                <DemoThumb demo={demos(e.name)} onDemo={onDemo} className="w-12 h-9" />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold text-white truncate">{e.name}</span>
                  <span className="block text-[11px] text-text-tertiary">{restLabel(e.restSeconds)} rest</span>
                </span>
                <span className="text-[13px] font-bold text-white tabular-nums flex-shrink-0">{e.sets} × {repsText(e)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}

      <button type="button" onClick={onSave} disabled={busy} className="w-full h-14 rounded-full ws-cta font-black text-[17px] flex items-center justify-center gap-2 disabled:opacity-60">
        {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <>Save Workout <CheckCircle2 className="w-5 h-5" /></>}
      </button>
      <div className="flex gap-2">
        <button type="button" onClick={onCustomise} className="flex-1 h-11 rounded-full text-[13px] font-bold text-accent" style={{ border: '1px solid rgb(var(--accent-rgb) / .5)' }}>Customise exercises</button>
        <button type="button" onClick={onChange} className="flex-1 h-11 rounded-full text-[13px] font-bold text-text-secondary" style={ROW}>Change my answers</button>
      </div>
      <p className="text-[11px] leading-relaxed text-text-tertiary text-center">Built by AI from our exercise library{answers.avoidAreas.length > 0 ? ', leaving out the areas you flagged' : ''}. Only you can see it. {MEDICAL_NOTE}</p>
    </div>
  );
}

/** After Save: the program is the member's, and one tap starts it. */
function SavedCard({ name, id }: { name: string; id: string | null }) {
  return (
    <div className="space-y-3">
      <StepBar step={5} />
      <div className="rounded-[24px] p-6 text-center space-y-3" style={GLOW} role="status">
        <span className="mx-auto w-16 h-16 rounded-full flex items-center justify-center bg-gradient-accent text-black shadow-glow-sm"><CheckCircle2 className="w-8 h-8" /></span>
        <h2 className="text-[22px] font-black text-white">Workout saved</h2>
        <p className="text-sm text-text-secondary"><b className="text-white">{name}</b> is in your programs. Open it to start, or find it any time under Training.</p>
        {id && <Link href={`/training/${id}`} className="ws-cta w-full h-14 rounded-full font-black text-[17px] flex items-center justify-center gap-2">Open my program <ChevronRight className="w-5 h-5" /></Link>}
        <Link href="/training" className="block text-sm font-bold text-accent">Back to Training</Link>
      </div>
    </div>
  );
}

/** A library exercise's demo: the still, the clip, or both. */
interface Demo { name: string; thumb?: string; video?: string }
type DemoFinder = (name: string) => Demo | undefined;

/**
 * The exercise's picture. With a clip behind it, it is a button that plays
 * the demo. An entry with a clip but no still shows the clip's own first
 * frame, so a demo that exists is never hidden behind a placeholder.
 */
function DemoThumb({ demo, onDemo, className }: { demo?: Demo; onDemo: (d: Demo) => void; className: string }) {
  const box = `${className} relative rounded-lg overflow-hidden flex-shrink-0 flex items-center justify-center bg-surface-elevated border border-white/10`;
  if (!demo) return <span className={box}><Dumbbell className="w-4 h-4 text-text-tertiary" /></span>;
  const still = demo.thumb
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={demo.thumb} alt="" loading="lazy" draggable={false} className={`${stillClass(demo.thumb)} absolute inset-0 w-full h-full object-cover`} />
    // #t=0.1 makes iPhone Safari paint a frame instead of a black box.
    : <video src={`${demo.video}#t=0.1`} preload="metadata" muted playsInline tabIndex={-1} className="absolute inset-0 w-full h-full object-cover pointer-events-none" />;
  if (!demo.video) return <span className={box}>{still}</span>;
  return (
    <button type="button" onClick={() => onDemo(demo)} aria-label={`Play ${demo.name} demo`} className={box}>
      {still}
      <span aria-hidden className="absolute bottom-0.5 right-0.5 w-4 h-4 rounded-full flex items-center justify-center bg-black/65 text-white border border-white/30"><Play className="w-2 h-2 ml-[1px]" fill="currentColor" /></span>
    </button>
  );
}

/** The demo clip, playing, over the page. Tap anywhere outside it to close. */
function DemoOverlay({ demo, onClose }: { demo: Demo; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[80] bg-black/85 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={`${demo.name} demo`} onClick={onClose}>
      <div className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
        <div className="rounded-[22px] overflow-hidden" style={GLOW}>
          <div className="relative w-full aspect-square"><ExerciseDemo name={demo.name} videoUrl={demo.video} poster={demo.thumb} className="absolute inset-0 w-full h-full object-cover" /></div>
          <div className="flex items-center gap-3 p-3.5">
            <p className="flex-1 min-w-0 text-[15px] font-black text-white truncate">{demo.name}</p>
            <button type="button" onClick={onClose} className="px-4 h-9 rounded-full text-sm font-bold text-black bg-gradient-accent flex-shrink-0">Close</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// A stable key for each exercise while it is dragged: the exercise has no id
// of its own until the program is saved.
const keys = new WeakMap<object, number>();
let nextKey = 1;
const keyOf = (e: object) => { let k = keys.get(e); if (!k) { k = nextKey++; keys.set(e, k); } return k; };

/** One exercise in the open day: picture, name, sets x reps, and a grip to drag it up or down. */
function ExerciseRow({ exercise: e, demo, onDemo }: { exercise: CustomExercise; demo?: Demo; onDemo: (d: Demo) => void }) {
  const controls = useDragControls();
  return (
    <Reorder.Item value={e} dragListener={false} dragControls={controls} className="flex items-center gap-3 py-1.5 border-b border-white/5 last:border-0 bg-transparent" style={{ position: 'relative' }}>
      <DemoThumb demo={demo} onDemo={onDemo} className="w-14 h-10" />
      <span className="flex-1 min-w-0 truncate text-sm font-semibold text-white">{e.name}</span>
      <span className="px-3 py-1.5 rounded-full text-[13px] font-bold text-white tabular-nums bg-surface-elevated flex-shrink-0">{e.sets} × {repsText(e)}</span>
      <span onPointerDown={(ev) => controls.start(ev)} role="button" aria-label={`Drag to reorder ${e.name}`} className="w-7 h-9 -mr-1 flex items-center justify-center text-text-tertiary cursor-grab active:cursor-grabbing flex-shrink-0" style={{ touchAction: 'none' }}>
        <GripVertical className="w-4 h-4" />
      </span>
    </Reorder.Item>
  );
}

/** The week exactly as it will be saved, read-only. */
function ProgramPreview({ name, weeks, ongoing, week, demos, onDemo, onClose }: { name: string; weeks: number; ongoing?: boolean; week: CustomDay[]; demos: DemoFinder; onDemo: (d: Demo) => void; onClose: () => void }) {
  const { value, problems } = cleanCustomProgram({ name, weeks, schedule: week, ongoing });
  const training = value.schedule.filter((d) => !d.isRest);
  const totalSets = training.reduce((a, d) => a + d.exercises.reduce((b, e) => b + e.sets, 0), 0);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);
  return (
    <div className="fixed inset-0 z-[70] flex flex-col" role="dialog" aria-modal="true" aria-label="Program preview" style={{ background: 'rgb(var(--background-rgb))' }}>
      <div className="px-4 pt-[calc(env(safe-area-inset-top)+12px)] pb-3 max-w-2xl w-full mx-auto flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">Preview</p>
          <h2 className="text-[20px] font-black text-white leading-tight truncate">{value.name || 'Your program'}</h2>
          <p className="text-xs text-text-secondary">{ongoing ? 'Ongoing' : `${value.weeks} weeks`} · {training.length} training {training.length === 1 ? 'day' : 'days'} a week · {totalSets} sets a week</p>
        </div>
        <button type="button" onClick={onClose} className="px-4 h-10 rounded-full text-sm font-bold text-black bg-gradient-accent flex-shrink-0">Close</button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pb-[calc(env(safe-area-inset-bottom)+20px)]">
        <div className="max-w-2xl mx-auto space-y-2.5">
          {problems.length > 0 && (
            <div className="rounded-2xl p-3 text-sm text-accent" style={{ border: '1px solid rgb(var(--accent-rgb) / .4)', background: 'rgb(var(--accent-rgb) / .08)' }}>
              <p className="font-bold">Before you can save</p>
              <ul className="mt-1 space-y-0.5 text-[13px] text-text-secondary">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
            </div>
          )}
          {value.schedule.map((d, i) => (
            <div key={i} className="rounded-[20px] p-3.5" style={d.isRest ? ROW : GLOW}>
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-[15px] font-black text-white">{DAY_NAMES[i]}</p>
                <p className={`text-xs truncate ${d.isRest ? 'text-text-tertiary' : 'text-accent font-bold'}`}>{d.isRest ? 'Rest Day' : d.label}</p>
              </div>
              {!d.isRest && (
                <ul className="mt-2">
                  {d.exercises.map((e, k) => {
                    return (
                      <li key={k} className="flex items-center gap-3 py-1.5 border-b border-white/5 last:border-0">
                        <DemoThumb demo={demos(e.name)} onDemo={onDemo} className="w-12 h-9" />
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm font-semibold text-white truncate">{e.name}</span>
                          <span className="block text-[11px] text-text-tertiary">{restLabel(e.restSeconds)} rest</span>
                        </span>
                        <span className="text-[13px] font-bold text-white tabular-nums flex-shrink-0">{e.sets} × {repsText(e)}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
