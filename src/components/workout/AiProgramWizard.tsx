'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Sparkles, Check, ShieldAlert, Loader2, Crown } from 'lucide-react';
import { auth } from '@/lib/firebase';
import { GOALS, EXPERIENCE, EQUIPMENT, FOCUS, AREAS, MINUTES, WEEKS, cleanAnswers, type BuildAnswers } from '@/lib/aiProgram';
import type { CustomProgramInput } from '@/lib/customProgram';

/**
 * The questions the AI builds a program from, one per screen. Answers start
 * from what the member already told us in onboarding, so most are a tap to
 * confirm. The last step sends them to /api/ai/build-my-program and hands
 * the checked result to the builder for review; nothing is saved here.
 */

const GLOW: React.CSSProperties = { border: '1px solid transparent', background: 'var(--hc-card-bg)', boxShadow: '0 0 30px -12px rgb(var(--accent-rgb) / .55), var(--hc-card-shadow)' };
const OFF: React.CSSProperties = { border: '1px solid rgb(var(--accent-rgb) / .22)', background: 'color-mix(in srgb, var(--surface) 88%, rgb(var(--accent-deep-rgb)) 12%)' };
const ON: React.CSSProperties = { border: '1px solid rgb(var(--accent-rgb) / .9)', background: 'rgb(var(--accent-rgb) / .14)', boxShadow: '0 0 22px -8px rgb(var(--accent-rgb) / .7)' };

export const MEDICAL_NOTE = 'We are not medical professionals and this is not medical advice. If you have pain, an injury or a health condition, see a doctor or physiotherapist before you train.';

type Step = 'goal' | 'experience' | 'days' | 'minutes' | 'equipment' | 'focus' | 'areas' | 'weeks';
const STEPS: Step[] = ['goal', 'experience', 'days', 'minutes', 'equipment', 'focus', 'areas', 'weeks'];
const TITLES: Record<Step, [string, string]> = {
  goal: ['What is your main goal?', 'The whole program is shaped around this.'],
  experience: ['How experienced are you?', 'Sets the exercises, the volume and the rep ranges.'],
  days: ['How many days a week?', 'Pick what you can keep up every week.'],
  minutes: ['How long is a session?', 'We fit the number of exercises to it.'],
  equipment: ['What can you train with?', 'Only exercises you have the kit for are used.'],
  focus: ['Anything to focus on?', 'Optional. Up to three areas get extra work.'],
  areas: ['Any pain or injury?', 'Tick an area and it is left out of your program completely.'],
  weeks: ['How many weeks?', 'The week repeats for this long.'],
};

function Choice({ on, onClick, label, hint, multi, capitalize }: { on: boolean; onClick: () => void; label: string; hint?: string; multi?: boolean; capitalize?: boolean }) {
  return (
    <button type="button" role={multi ? 'checkbox' : 'radio'} aria-checked={on} onClick={onClick}
      className="w-full flex items-center gap-3 px-4 min-h-[56px] py-2.5 rounded-[18px] text-left active:scale-[.99] transition-transform" style={on ? ON : OFF}>
      <span className="flex-1 min-w-0">
        <span className={`block text-[15px] font-bold text-white ${capitalize ? 'capitalize' : ''}`}>{label}</span>
        {hint && <span className="block text-xs text-text-secondary mt-0.5">{hint}</span>}
      </span>
      <span className={`w-6 h-6 flex items-center justify-center flex-shrink-0 ${multi ? 'rounded-md' : 'rounded-full'} ${on ? 'bg-accent text-black' : 'border border-white/25'}`}>{on && <Check className="w-4 h-4" strokeWidth={3} />}</span>
    </button>
  );
}

export function AiProgramWizard({ defaults, onBuilt }: {
  /** From the member's profile; anything missing falls back to a sensible default. */
  defaults: Partial<BuildAnswers>;
  onBuilt: (program: CustomProgramInput, answers: BuildAnswers) => void;
}) {
  const [a, setA] = useState<BuildAnswers>(() => cleanAnswers(defaults));
  const [i, setI] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [membersOnly, setMembersOnly] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);

  // Whether this account may use it, and how many builds are left today.
  useEffect(() => {
    let alive = true;
    (async () => {
      const token = await auth.currentUser?.getIdToken().catch(() => null);
      if (!token) return;
      const res = await fetch('/api/ai/build-my-program', { headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
      if (!res || !alive) return;
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json.membersOnly) setMembersOnly(true);
      else if (res.ok && typeof json.remaining === 'number') setRemaining(json.remaining);
    })();
    return () => { alive = false; };
  }, []);

  const step = STEPS[i];
  const last = i === STEPS.length - 1;
  const set = (patch: Partial<BuildAnswers>) => setA((p) => ({ ...p, ...patch }));
  const toggle = <K extends 'focus' | 'avoidAreas'>(key: K, v: string, max: number) => setA((p) => {
    const cur = p[key] as string[];
    const next = cur.includes(v) ? cur.filter((x) => x !== v) : cur.length >= max ? cur : [...cur, v];
    return { ...p, [key]: next };
  });

  const build = async () => {
    setBusy(true); setError(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/ai/build-my-program', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ answers: a }) });
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json.membersOnly) { setMembersOnly(true); return; }
      if (!res.ok || !json.program) { setError(json.error || 'Something went wrong. Try again.'); if (typeof json.remaining === 'number') setRemaining(json.remaining); return; }
      onBuilt(json.program as CustomProgramInput, cleanAnswers(json.answers ?? a));
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  if (membersOnly) {
    return (
      <div className="rounded-[22px] p-6 text-center space-y-3" style={GLOW}>
        <span className="mx-auto w-14 h-14 rounded-2xl flex items-center justify-center text-accent" style={{ border: '1px solid rgb(var(--accent-rgb) / .45)', background: 'rgb(var(--accent-rgb) / .10)' }}><Crown className="w-7 h-7" /></span>
        <h2 className="text-xl font-black text-white">Members only</h2>
        <p className="text-sm text-text-secondary">Your own program, built by AI from your answers, is part of membership.</p>
        <Link href="/membership" className="ws-cta w-full h-12 rounded-full font-black text-[15px] flex items-center justify-center">See membership</Link>
      </div>
    );
  }

  if (busy) {
    return (
      <div className="rounded-[22px] p-8 text-center space-y-4" style={GLOW} role="status" aria-live="polite">
        <Loader2 className="w-9 h-9 text-accent animate-spin mx-auto" />
        <h2 className="text-xl font-black text-white">Building your program</h2>
        <p className="text-sm text-text-secondary">Choosing exercises from the library and checking every set, rep and rest time. This takes about 20 seconds.</p>
      </div>
    );
  }

  const [title, sub] = TITLES[step];
  return (
    // Fills the screen between the header and the bottom bar: the question
    // at the top, the buttons at the bottom where the thumb is, no dead space
    // under a short question.
    <div className="flex flex-col gap-3 min-h-[calc(100dvh-13.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))]">
      <div className="flex items-center gap-1.5" aria-label={`Question ${i + 1} of ${STEPS.length}`}>
        {STEPS.map((s, k) => <span key={s} className={`h-1.5 flex-1 rounded-full ${k <= i ? 'bg-accent' : 'bg-white/10'}`} />)}
      </div>

      <div className="rounded-[22px] p-4" style={GLOW}>
        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-accent"><Sparkles className="w-3.5 h-3.5" /> Question {i + 1} of {STEPS.length}</p>
        <h2 className="text-[22px] font-black text-white leading-tight mt-1.5">{title}</h2>
        <p className="text-[13px] text-text-secondary mt-1">{sub}</p>

        <div className="mt-4 space-y-2" role={step === 'focus' || step === 'areas' ? 'group' : 'radiogroup'} aria-label={title}>
          {step === 'goal' && GOALS.map((g) => <Choice key={g.id} on={a.goal === g.id} onClick={() => set({ goal: g.id })} label={g.label} hint={g.hint} />)}
          {step === 'experience' && EXPERIENCE.map((g) => <Choice key={g.id} on={a.experience === g.id} onClick={() => set({ experience: g.id })} label={g.label} hint={g.hint} />)}
          {step === 'equipment' && EQUIPMENT.map((g) => <Choice key={g.id} on={a.equipment === g.id} onClick={() => set({ equipment: g.id })} label={g.label} hint={g.hint} />)}
          {step === 'days' && (
            <div className="grid grid-cols-5 gap-2">
              {[2, 3, 4, 5, 6].map((n) => <button key={n} type="button" role="radio" aria-checked={a.daysPerWeek === n} onClick={() => set({ daysPerWeek: n })} className="h-14 rounded-2xl text-lg font-black text-white" style={a.daysPerWeek === n ? ON : OFF}>{n}</button>)}
            </div>
          )}
          {step === 'minutes' && (
            <div className="grid grid-cols-5 gap-2">
              {MINUTES.map((n) => <button key={n} type="button" role="radio" aria-checked={a.minutes === n} onClick={() => set({ minutes: n })} className="h-14 rounded-2xl text-white" style={a.minutes === n ? ON : OFF}><span className="block text-lg font-black leading-none">{n}</span><span className="block text-[10px] text-text-secondary mt-0.5">min</span></button>)}
            </div>
          )}
          {step === 'weeks' && (
            <div className="grid grid-cols-4 gap-2">
              {WEEKS.map((n) => <button key={n} type="button" role="radio" aria-checked={a.weeks === n} onClick={() => set({ weeks: n })} className="h-14 rounded-2xl text-white" style={a.weeks === n ? ON : OFF}><span className="block text-lg font-black leading-none">{n}</span><span className="block text-[10px] text-text-secondary mt-0.5">weeks</span></button>)}
            </div>
          )}
          {step === 'focus' && (
            <div className="grid grid-cols-2 gap-2">
              {FOCUS.map((f) => <Choice key={f} multi capitalize on={a.focus.includes(f)} onClick={() => toggle('focus', f, 3)} label={f} />)}
            </div>
          )}
          {step === 'areas' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {AREAS.map((f) => <Choice key={f.id} multi on={a.avoidAreas.includes(f.id)} onClick={() => toggle('avoidAreas', f.id, AREAS.length)} label={f.label} />)}
              </div>
              <div className="flex items-start gap-2.5 rounded-2xl p-3 mt-1" style={{ border: '1px solid rgb(var(--accent-rgb) / .4)', background: 'rgb(var(--accent-rgb) / .08)' }}>
                <ShieldAlert className="w-5 h-5 text-accent flex-shrink-0 mt-0.5" />
                <p className="text-[12px] leading-relaxed text-text-secondary">
                  {a.avoidAreas.length > 0 && <><b className="text-white">Nothing that loads {a.avoidAreas.length === 1 ? 'that area' : 'those areas'} will be in your program.</b> We do not work around injuries. </>}
                  {MEDICAL_NOTE}
                </p>
              </div>
            </>
          )}
        </div>
      </div>

      {error && <div role="alert" className="text-sm text-red-400 text-center bg-red-400/10 border border-red-400/20 rounded-2xl p-3">{error}</div>}

      <div className="flex items-center gap-2 mt-auto pt-1">
        {i > 0 && (
          <button type="button" onClick={() => { setI(i - 1); setError(null); }} aria-label="Previous question" className="w-14 h-14 rounded-full flex items-center justify-center text-white flex-shrink-0" style={OFF}><ChevronLeft className="w-5 h-5" /></button>
        )}
        {last ? (
          <button type="button" onClick={build} disabled={remaining === 0} className="ws-cta flex-1 h-14 rounded-full font-black text-[17px] flex items-center justify-center gap-2 disabled:opacity-50">
            <Sparkles className="w-5 h-5" /> Build My Program
          </button>
        ) : (
          <button type="button" onClick={() => setI(i + 1)} className="ws-cta flex-1 h-14 rounded-full font-black text-[17px] flex items-center justify-center gap-1.5">
            Next <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>
      {last && remaining !== null && <p className="text-[11px] text-text-tertiary text-center">{remaining === 0 ? 'You have used this week’s builds. You can build again from Monday.' : `${remaining} ${remaining === 1 ? 'build' : 'builds'} left this week`}</p>}
    </div>
  );
}
