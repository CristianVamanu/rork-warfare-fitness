'use client';

import { nativeBillingBlocked } from '@/lib/native/billing';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ChevronRight, Check, ShieldAlert, Loader2, Crown, Sparkles, X,
  Dumbbell, Flame, Trophy, Footprints, HeartPulse,
  PersonStanding, BicepsFlexed, Target, Weight, Cog, Infinity as BandIcon,
  Timer, BarChart3, CalendarDays,
} from 'lucide-react';
import { auth } from '@/lib/firebase';
import { reportIssue } from '@/lib/reportIssue';
import { GOALS, STYLES, KIT, EXPERIENCE, AREAS, MINUTES, DAYS, cleanAnswers, cleanKit, type BuildAnswers, type KitId } from '@/lib/aiProgram';
import type { CustomProgramInput } from '@/lib/customProgram';

/**
 * The Workout Builder questions: goal, style, equipment, details. A member
 * who gave a goal or equipment at sign-up is not asked for it again (a line
 * shows what is being used, with Change). Screen 5,
 * the review, belongs to the builder page, which receives the checked
 * program from here. Answers start from what the member told us in
 * onboarding and survive going back and forth; nothing is saved here.
 */

export const MEDICAL_NOTE = 'We are not medical professionals and this is not medical advice. If you have pain, an injury or a health condition, see a doctor or physiotherapist before you train.';

const CARD: React.CSSProperties = { border: '1px solid transparent', background: 'var(--hc-card-bg)', boxShadow: '0 0 30px -14px rgb(var(--accent-rgb) / .45), var(--hc-card-shadow)' };
const OFF: React.CSSProperties = { border: '1px solid rgb(var(--accent-rgb) / .20)', background: 'color-mix(in srgb, var(--surface) 90%, rgb(var(--accent-deep-rgb)) 10%)' };
const ON: React.CSSProperties = { border: '1.5px solid rgb(var(--accent-rgb) / .95)', background: 'rgb(var(--accent-rgb) / .12)', boxShadow: '0 0 20px -8px rgb(var(--accent-rgb) / .7)' };

export const STEP_COUNT = 5;

/** The five-segment bar at the top of every builder screen. */
export function StepBar({ step }: { step: number }) {
  return (
    <div className="flex items-center gap-1.5" role="progressbar" aria-label="Workout Builder progress" aria-valuemin={1} aria-valuemax={STEP_COUNT} aria-valuenow={step}>
      {Array.from({ length: STEP_COUNT }, (_, k) => <span key={k} className={`h-1.5 flex-1 rounded-full transition-colors ${k < step ? 'bg-gradient-accent' : 'bg-white/10'}`} />)}
    </div>
  );
}

const GOAL_ICON: Record<string, React.ElementType> = { 'build-muscle': Dumbbell, 'lose-fat': Flame, strength: Trophy, endurance: Footprints, 'general-fitness': HeartPulse };
const STYLE_ICON: Record<string, React.ElementType> = { 'full-body': PersonStanding, 'upper-body': BicepsFlexed, 'lower-body': Footprints, core: Target };
const KIT_ICON: Record<string, React.ElementType> = { dumbbells: Dumbbell, barbell: Weight, machines: Cog, bands: BandIcon, bodyweight: PersonStanding };

const Tick = ({ on, square }: { on: boolean; square?: boolean }) => (
  <span aria-hidden className={`w-6 h-6 flex items-center justify-center flex-shrink-0 ${square ? 'rounded-md' : 'rounded-full'} ${on ? 'bg-gradient-accent text-black' : 'border border-white/20'}`}>
    {on && <Check className="w-4 h-4" strokeWidth={3} />}
  </span>
);

/** A full-width option row: icon, label, tick. */
function Row({ on, onClick, icon: Icon, label, multi }: { on: boolean; onClick: () => void; icon: React.ElementType; label: string; multi?: boolean }) {
  return (
    <button type="button" role={multi ? 'checkbox' : 'radio'} aria-checked={on} onClick={onClick}
      className="w-full flex items-center gap-3.5 px-4 h-[54px] rounded-2xl text-left active:scale-[.99] transition-transform" style={on ? ON : OFF}>
      <Icon className="w-5 h-5 text-accent flex-shrink-0" aria-hidden />
      <span className="flex-1 min-w-0 text-[15px] font-semibold text-white truncate">{label}</span>
      <Tick on={on} square={multi} />
    </button>
  );
}

/** The bottom sheet a detail row opens. */
function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="w-full max-w-lg rounded-t-[26px] px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+18px)] space-y-2" style={{ background: 'rgb(var(--background-rgb))', borderTop: '1px solid rgb(var(--accent-rgb) / .35)' }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between pb-1">
          <h3 className="text-[17px] font-black text-white">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 rounded-full flex items-center justify-center text-text-secondary" style={OFF}><X className="w-4 h-4" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

const QUESTIONS: Array<[string, string]> = [
  ['What’s your goal?', 'Choose one to get started.'],
  ['Customise your workout style', 'Pick how you want to train.'],
  ['What equipment do you have?', 'Select all that apply.'],
  ['Set your workout details', 'Adjust the settings for your plan.'],
];

export function AiProgramWizard({ defaults, initial, step, onStep, onBuilt, known, askAll, onAskAll }: {
  /** From the member's profile; anything missing falls back to a sensible default. */
  defaults: Partial<BuildAnswers>;
  /** Answers from a previous build, so "go back" from the review keeps them. */
  initial?: BuildAnswers | null;
  /** 0-3: which question is showing. Owned by the page so its Back button can step through. */
  step: number;
  onStep: (n: number) => void;
  onBuilt: (program: CustomProgramInput, answers: BuildAnswers) => void;
  /** Which answers the member already gave at sign-up. Those questions are not asked again unless they choose to change them. */
  known?: { goal: boolean; kit: boolean };
  /** True once the member chose to change the sign-up answers: every question is then shown. */
  askAll?: boolean;
  onAskAll?: () => void;
}) {
  const [a, setA] = useState<BuildAnswers>(() => initial ?? cleanAnswers(defaults));
  // Style is asked, not assumed: Next stays off until one is tapped. The goal is too, unless the member already gave it at sign-up.
  const [picked, setPicked] = useState({ goal: !!initial || !!known?.goal, style: !!initial });
  // The goal can arrive a moment after this screen (the profile loads): count it as answered then.
  useEffect(() => { if (known?.goal) { setPicked((p) => (p.goal ? p : { ...p, goal: true })); setA((p) => ({ ...p, goal: cleanAnswers(defaults).goal })); } if (known?.kit) setA((p) => ({ ...p, kit: cleanAnswers(defaults).kit })); /* only when the sign-up answers first arrive */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known?.goal, known?.kit]);
  const skipping = !askAll && !!known && (known.goal || known.kit);
  const [sheet, setSheet] = useState<null | 'minutes' | 'intensity' | 'days' | 'areas'>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [membersOnly, setMembersOnly] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);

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

  const set = (patch: Partial<BuildAnswers>) => setA((p) => ({ ...p, ...patch }));
  const toggleKit = (k: KitId) => setA((p) => {
    // Bodyweight only means nothing else; any real kit replaces it.
    if (k === 'bodyweight') return { ...p, kit: ['bodyweight'] };
    const cur = p.kit.filter((x) => x !== 'bodyweight');
    const next = cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k];
    return { ...p, kit: cleanKit(next) };
  });
  const toggleArea = (id: BuildAnswers['avoidAreas'][number]) => setA((p) => ({ ...p, avoidAreas: p.avoidAreas.includes(id) ? p.avoidAreas.filter((x) => x !== id) : [...p.avoidAreas, id] }));

  const canNext = step === 0 ? picked.goal : step === 1 ? picked.style : true;

  const build = async () => {
    setBusy(true); setError(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/ai/build-my-program', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ answers: a }) });
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json.membersOnly) { setMembersOnly(true); return; }
      if (typeof json.remaining === 'number') setRemaining(json.remaining);
      if (!res.ok || !json.program) {
        // Every failure the builder knows about comes with its own message. One
        // without is the server or the proxy in front of it answering with
        // something else (a timeout page, a crash): say so with the code, and
        // report it, because "something went wrong" told nobody anything.
        if (!json.error) reportIssue(`Workout builder: build failed with no message (HTTP ${res.status})`);
        setError(json.error || `The server did not answer properly (code ${res.status}). Nothing was saved. Try again in a moment.`);
        return;
      }
      onBuilt(json.program as CustomProgramInput, cleanAnswers(json.answers ?? a));
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  if (membersOnly) {
    return (
      <div className="rounded-[24px] p-6 text-center space-y-3" style={CARD}>
        <span className="mx-auto w-14 h-14 rounded-2xl flex items-center justify-center text-accent" style={{ border: '1px solid rgb(var(--accent-rgb) / .45)', background: 'rgb(var(--accent-rgb) / .10)' }}><Crown className="w-7 h-7" /></span>
        <h2 className="text-xl font-black text-white">Members only</h2>
        <p className="text-sm text-text-secondary">Your own workout, built by AI from your answers, is part of membership.</p>
        <Link href={nativeBillingBlocked() ? '/membership' : '/profile'} className="ws-cta w-full h-12 rounded-full font-black text-[15px] flex items-center justify-center">See membership</Link>
      </div>
    );
  }

  if (busy) {
    return (
      <div className="space-y-3">
        <StepBar step={4} />
        <div className="rounded-[24px] p-8 text-center space-y-4" style={CARD} role="status" aria-live="polite">
          <Loader2 className="w-9 h-9 text-accent animate-spin mx-auto" />
          <h2 className="text-xl font-black text-white">Creating your workout</h2>
          <p className="text-sm text-text-secondary">Choosing exercises you have the equipment for and checking every set, rep and rest time. About 20 seconds.</p>
        </div>
      </div>
    );
  }

  const [title, sub] = QUESTIONS[step];
  const details: Array<{ key: 'minutes' | 'intensity' | 'days' | 'areas'; icon: React.ElementType; label: string; value: string }> = [
    { key: 'minutes', icon: Timer, label: 'Workout duration', value: `${a.minutes} min` },
    { key: 'intensity', icon: BarChart3, label: 'Intensity level', value: EXPERIENCE.find((x) => x.id === a.experience)!.label.split(' / ')[0] },
    { key: 'days', icon: CalendarDays, label: 'Days per week', value: `${a.daysPerWeek} days` },
    { key: 'areas', icon: ShieldAlert, label: 'Pain or injury', value: a.avoidAreas.length ? `${a.avoidAreas.length} to avoid` : 'None' },
  ];

  return (
    <div className="flex flex-col gap-3 min-h-[calc(100dvh-13.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))]">
      <StepBar step={step + 1} />

      <div className="rounded-[24px] p-4" style={CARD}>
        <h2 className="text-[22px] font-black text-white leading-tight">{title}</h2>
        <p className="text-[14px] text-text-secondary mt-1">{sub}</p>
        {/* What we already know from sign-up, used without asking again. */}
        {skipping && step === 1 && (
          <div data-testid="known-answers" className="mt-3 rounded-2xl px-3.5 py-2.5 flex items-center gap-3" style={OFF}>
            <p className="flex-1 min-w-0 text-[12px] text-text-secondary leading-snug">
              Using your sign-up answers.
              {known?.goal && <> Goal: <span className="font-bold text-white">{GOALS.find((g) => g.id === a.goal)?.label}</span>.</>}
              {known?.kit && <> Equipment: <span className="font-bold text-white">{a.kit.map((k) => KIT.find((x) => x.id === k)?.label).filter(Boolean).join(', ')}</span>.</>}
            </p>
            <button type="button" onClick={() => { onAskAll?.(); onStep(0); }} className="flex-shrink-0 text-[12px] font-bold text-accent">Change</button>
          </div>
        )}

        <div className="mt-4">
          {step === 0 && (
            <div className="space-y-2" role="radiogroup" aria-label={title}>
              {GOALS.map((g) => <Row key={g.id} on={picked.goal && a.goal === g.id} onClick={() => { set({ goal: g.id }); setPicked((p) => ({ ...p, goal: true })); }} icon={GOAL_ICON[g.id]} label={g.label} />)}
            </div>
          )}
          {step === 1 && (
            <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label={title}>
              {STYLES.map((st) => {
                const on = picked.style && a.style === st.id;
                const Icon = STYLE_ICON[st.id];
                return (
                  <button key={st.id} type="button" role="radio" aria-checked={on} onClick={() => { set({ style: st.id }); setPicked((p) => ({ ...p, style: true })); }}
                    className="relative flex flex-col items-center justify-center text-center gap-1.5 h-[132px] rounded-2xl px-2 active:scale-[.98] transition-transform" style={on ? ON : OFF}>
                    {on && <span className="absolute top-2.5 right-2.5"><Tick on /></span>}
                    <Icon className="w-9 h-9 text-accent" strokeWidth={1.6} aria-hidden />
                    <span className="text-[15px] font-bold text-white leading-tight">{st.label}</span>
                    <span className="text-[12px] text-text-secondary leading-tight">({st.hint})</span>
                  </button>
                );
              })}
            </div>
          )}
          {step === 2 && (
            <div className="space-y-2" role="group" aria-label={title}>
              {KIT.map((k) => <Row key={k.id} multi on={a.kit.includes(k.id)} onClick={() => toggleKit(k.id)} icon={KIT_ICON[k.id]} label={k.label} />)}
              <p className="text-[12px] text-text-tertiary pt-1">Only exercises you can do with what you tick are used. Bodyweight only means no equipment at all.</p>
            </div>
          )}
          {step === 3 && (
            <div className="rounded-2xl overflow-hidden" style={OFF}>
              {details.map((d, k) => (
                <button key={d.key} type="button" onClick={() => setSheet(d.key)} className={`w-full flex items-center gap-3.5 px-4 h-[54px] text-left ${k > 0 ? 'border-t border-white/10' : ''}`}>
                  <d.icon className="w-5 h-5 text-accent flex-shrink-0" aria-hidden />
                  <span className="flex-1 min-w-0 text-[15px] font-semibold text-white truncate">{d.label}</span>
                  <span className="text-[14px] font-semibold text-text-secondary">{d.value}</span>
                  <ChevronRight className="w-4 h-4 text-text-tertiary flex-shrink-0" aria-hidden />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {step === 3 && a.avoidAreas.length > 0 && (
        <p className="flex items-start gap-2 text-[12px] leading-relaxed text-text-secondary px-1"><ShieldAlert className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" /> Nothing that loads the {a.avoidAreas.length === 1 ? 'area' : 'areas'} you flagged will be in your workout. {MEDICAL_NOTE}</p>
      )}
      {error && <div role="alert" className="text-sm text-red-400 text-center bg-red-400/10 border border-red-400/20 rounded-2xl p-3">{error}</div>}

      <div className="mt-auto pt-1 space-y-2">
        {step < 3 ? (
          <button type="button" onClick={() => onStep(step === 1 && skipping && known?.kit ? 3 : step + 1)} disabled={!canNext} className="ws-cta w-full h-14 rounded-full font-black text-[17px] flex items-center justify-center gap-1.5 disabled:opacity-50">
            Next <ChevronRight className="w-5 h-5" />
          </button>
        ) : (
          <button type="button" onClick={build} disabled={remaining === 0} className="ws-cta w-full h-14 rounded-full font-black text-[17px] flex items-center justify-center gap-2 disabled:opacity-50">
            Create My Workout <Sparkles className="w-5 h-5" />
          </button>
        )}
        {step === 3 && remaining !== null && <p className="text-[11px] text-text-tertiary text-center">{remaining === 0 ? 'You have used this month’s builds. You can build again next month.' : `${remaining} ${remaining === 1 ? 'build' : 'builds'} left this month`}</p>}
      </div>

      {sheet === 'minutes' && (
        <Sheet title="Workout duration" onClose={() => setSheet(null)}>
          <div className="grid grid-cols-3 gap-2">
            {MINUTES.map((n) => <button key={n} type="button" role="radio" aria-checked={a.minutes === n} onClick={() => { set({ minutes: n }); setSheet(null); }} className="h-14 rounded-2xl text-white" style={a.minutes === n ? ON : OFF}><span className="text-lg font-black">{n}</span> <span className="text-xs text-text-secondary">min</span></button>)}
          </div>
        </Sheet>
      )}
      {sheet === 'intensity' && (
        <Sheet title="Intensity level" onClose={() => setSheet(null)}>
          {EXPERIENCE.map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={a.experience === x.id} onClick={() => { set({ experience: x.id }); setSheet(null); }} className="w-full flex items-center gap-3 px-4 min-h-[58px] py-2 rounded-2xl text-left" style={a.experience === x.id ? ON : OFF}>
              <span className="flex-1 min-w-0"><span className="block text-[15px] font-bold text-white">{x.label}</span><span className="block text-xs text-text-secondary">{x.hint}</span></span>
              <Tick on={a.experience === x.id} />
            </button>
          ))}
        </Sheet>
      )}
      {sheet === 'days' && (
        <Sheet title="Days per week" onClose={() => setSheet(null)}>
          <div className="grid grid-cols-5 gap-2">
            {DAYS.map((n) => <button key={n} type="button" role="radio" aria-checked={a.daysPerWeek === n} onClick={() => { set({ daysPerWeek: n }); setSheet(null); }} className="h-14 rounded-2xl text-lg font-black text-white" style={a.daysPerWeek === n ? ON : OFF}>{n}</button>)}
          </div>
        </Sheet>
      )}
      {sheet === 'areas' && (
        <Sheet title="Pain or injury" onClose={() => setSheet(null)}>
          <p className="text-[13px] text-text-secondary">Tick an area and it is left out of your workout completely. We do not work around injuries.</p>
          <div className="grid grid-cols-2 gap-2">
            {AREAS.map((f) => {
              const on = a.avoidAreas.includes(f.id);
              return (
                <button key={f.id} type="button" role="checkbox" aria-checked={on} onClick={() => toggleArea(f.id)} className="flex items-center gap-2 px-3.5 h-12 rounded-2xl text-left" style={on ? ON : OFF}>
                  <span className="flex-1 min-w-0 text-[14px] font-semibold text-white truncate">{f.label}</span>
                  <Tick on={on} square />
                </button>
              );
            })}
          </div>
          <p className="text-[11px] leading-relaxed text-text-tertiary">{MEDICAL_NOTE}</p>
          <button type="button" onClick={() => setSheet(null)} className="ws-cta w-full h-12 rounded-full font-black text-[15px]">Done</button>
        </Sheet>
      )}
    </div>
  );
}
