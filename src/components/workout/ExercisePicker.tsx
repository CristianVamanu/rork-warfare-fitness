'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { X, Search, Plus, Check, Play, Dumbbell } from 'lucide-react';
import type { ExerciseVideo } from '@/types';

/**
 * The exercise library as a picker: search, filter by muscle, watch the
 * demo, add. Opened by "Add Exercise" in the Workout Builder, so a member
 * chooses from what the app can actually demonstrate instead of typing a
 * name and hoping it matches. A name that is not in the library can still
 * be added as typed.
 *
 * Only one demo plays at a time, and a clip is only requested when its row
 * is opened: a list of sixty autoplaying videos would stall a phone.
 */
export function ExercisePicker({ open, library, loading, added, onAdd, onClose, dayName, focus }: {
  open: boolean;
  library: ExerciseVideo[];
  loading: boolean;
  /** Names already on this day, shown as added. */
  added: string[];
  onAdd: (name: string) => void;
  onClose: () => void;
  dayName: string;
  /** Muscles to start filtered on (from Progress: the ones that are ready to train). The first one the library has is used. */
  focus?: string[];
}) {
  const [q, setQ] = useState('');
  const [muscle, setMuscle] = useState('all');
  const [playing, setPlaying] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const muscles = useMemo(() => {
    const count = new Map<string, number>();
    for (const v of library) for (const m of v.muscleGroups ?? []) { const k = m.trim().toLowerCase(); if (k) count.set(k, (count.get(k) ?? 0) + 1); }
    return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([m]) => m);
  }, [library]);
  // The library tags thighs as "legs" and upper arms as "arms" on some clips, so try the muscle, then its wider group.
  const focusMuscle = useMemo(() => {
    const wider: Record<string, string[]> = { quads: ['quadriceps', 'legs'], hamstrings: ['legs'], glutes: ['legs'], calves: ['legs'], biceps: ['arms'], triceps: ['arms'], forearms: ['arms'], core: ['abs', 'abdominals'], traps: ['trapezius', 'back'] };
    for (const f of focus ?? []) for (const m of [f, ...(wider[f] ?? [])]) if (muscles.includes(m)) return m;
    return 'all';
  }, [focus, muscles]);

  useEffect(() => {
    if (!open) return;
    setQ(''); setMuscle(focusMuscle); setPlaying(null);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [open, onClose, focusMuscle]);


  const term = q.trim().toLowerCase();
  const shown = useMemo(() => library.filter((v) => {
    if (muscle !== 'all' && !(v.muscleGroups ?? []).some((m) => m.trim().toLowerCase() === muscle)) return false;
    if (!term) return true;
    return [v.name, ...(v.aliases ?? []), ...(v.muscleGroups ?? []), ...(v.equipment ?? [])].some((s) => String(s).toLowerCase().includes(term));
  }), [library, muscle, term]);

  const addedSet = useMemo(() => new Set(added.map((n) => n.trim().toLowerCase())), [added]);
  const typed = q.trim();
  const canAddTyped = typed.length >= 2 && !library.some((v) => v.name.toLowerCase() === typed.toLowerCase());

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] flex flex-col" role="dialog" aria-modal="true" aria-label={`Add an exercise to ${dayName}`} style={{ background: 'rgb(var(--background-rgb))' }}>
      <div className="px-4 pt-[calc(env(safe-area-inset-top)+12px)] pb-3 max-w-2xl w-full mx-auto">
        <div className="flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <h2 className="text-[20px] font-black text-white leading-tight">Exercise Library</h2>
            <p className="text-xs text-text-secondary">Adding to {dayName} · tap the picture for the demo</p>
          </div>
          <button type="button" onClick={onClose} className="px-4 h-10 rounded-full text-sm font-bold text-black bg-gradient-accent flex-shrink-0">Done</button>
        </div>
        <label className="relative block mt-3">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-tertiary" aria-hidden />
          <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search exercises" aria-label="Search exercises" enterKeyHint="search"
            className="w-full h-11 rounded-full bg-surface-elevated border border-white/10 pl-10 pr-10 text-[15px] text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/60" />
          {q && <button type="button" onClick={() => { setQ(''); searchRef.current?.focus(); }} aria-label="Clear search" className="absolute inset-y-0 right-0 w-10 flex items-center justify-center text-text-tertiary"><X className="w-4 h-4" /></button>}
        </label>
        {muscles.length > 0 && (
          <div className="flex gap-2 mt-3 overflow-x-auto no-scrollbar -mx-4 px-4" role="group" aria-label="Muscle group">
            {['all', ...muscles].map((m) => (
              <button key={m} type="button" aria-pressed={muscle === m} onClick={() => setMuscle(m)}
                className={`px-3.5 h-8 rounded-full text-xs font-bold capitalize whitespace-nowrap flex-shrink-0 border ${muscle === m ? 'bg-accent text-black border-accent' : 'border-white/10 text-text-secondary'}`}>{m === 'all' ? 'All' : m}</button>
            ))}
          </div>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pb-[calc(env(safe-area-inset-bottom)+20px)]">
        <div className="max-w-2xl mx-auto space-y-2">
          {canAddTyped && (
            <button type="button" onClick={() => { onAdd(typed); setQ(''); }}
              className="w-full flex items-center gap-3 p-3 rounded-2xl text-left border border-dashed border-accent/50 text-accent">
              <span className="w-9 h-9 rounded-full flex items-center justify-center bg-accent/10 flex-shrink-0"><Plus className="w-4 h-4" /></span>
              <span className="text-sm font-bold truncate">Add “{typed}” as my own exercise</span>
            </button>
          )}
          {loading && library.length === 0 && [0, 1, 2, 3, 4].map((i) => <div key={i} className="h-[76px] rounded-2xl bg-surface-elevated animate-pulse" />)}
          {!loading && shown.length === 0 && !canAddTyped && (
            <p className="text-sm text-text-secondary text-center py-10">{library.length === 0 ? 'The exercise library could not be loaded. Check your connection, or type a name above to add your own.' : 'No exercise matches. Try another word.'}</p>
          )}
          {shown.map((v) => {
            const isAdded = addedSet.has(v.name.trim().toLowerCase());
            const isPlaying = playing === v.id;
            return (
              <div key={v.id} className="rounded-2xl overflow-hidden" style={{ border: '1px solid rgb(var(--accent-rgb) / .18)', background: 'color-mix(in srgb, var(--surface) 88%, rgb(var(--accent-deep-rgb)) 12%)' }}>
                <div className="flex items-center gap-3 p-2.5">
                  <button type="button" onClick={() => setPlaying(isPlaying ? null : v.id)} disabled={!v.videoUrl} aria-label={`${isPlaying ? 'Close' : 'Play'} ${v.name} demo`} aria-expanded={isPlaying}
                    className="relative w-[72px] h-[56px] rounded-xl overflow-hidden flex-shrink-0 flex items-center justify-center bg-surface-elevated border border-white/10">
                    {/* eslint-disable @next/next/no-img-element */}
                    {v.thumbnailUrl ? <img src={v.thumbnailUrl} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
                      // No still on the library entry: show the clip's own first frame rather than a placeholder.
                      : v.videoUrl ? <video src={`${v.videoUrl}#t=0.1`} preload="metadata" muted playsInline tabIndex={-1} className="absolute inset-0 w-full h-full object-cover pointer-events-none" />
                      : <Dumbbell className="w-5 h-5 text-text-tertiary" />}
                    {v.videoUrl && <span className="absolute bottom-1 right-1 w-5 h-5 rounded-full flex items-center justify-center bg-black/65 text-white border border-white/30"><Play className="w-2.5 h-2.5 ml-[1px]" fill="currentColor" /></span>}
                  </button>
                  <div className="flex-1 min-w-0">
                    <p className="text-[15px] font-bold text-white leading-tight truncate">{v.name}</p>
                    <p className="text-xs text-text-secondary capitalize truncate mt-0.5">{[...(v.muscleGroups ?? []), ...(v.equipment ?? [])].filter(Boolean).slice(0, 3).join(' · ') || 'Exercise'}</p>
                  </div>
                  <button type="button" onClick={() => { if (!isAdded) onAdd(v.name); }} aria-label={isAdded ? `${v.name} added` : `Add ${v.name}`} disabled={isAdded}
                    className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${isAdded ? 'bg-success/20 text-success' : 'bg-gradient-accent text-black shadow-glow-sm active:scale-95 transition-transform'}`}>
                    {isAdded ? <Check className="w-5 h-5" strokeWidth={3} /> : <Plus className="w-5 h-5" strokeWidth={2.5} />}
                  </button>
                </div>
                {isPlaying && v.videoUrl && (
                  <video src={v.videoUrl} poster={v.thumbnailUrl} autoPlay muted loop playsInline controls={false} className="w-full aspect-video object-cover bg-black" />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
