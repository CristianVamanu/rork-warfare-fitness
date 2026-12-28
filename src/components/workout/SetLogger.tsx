'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Info, Minus, Pencil, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { haptic } from '@/lib/haptics';
import { clamp, tidy } from './ruler';
import { WeightRuler } from './WeightRuler';

export interface FormTip { text: string; wrong: boolean; flip?: () => void }

/** A form cue in the card's title line: what to do, or the mistake being shown. */
export function TipLine({ tip }: { tip: FormTip }) {
  return (
    <div className={`sl-tip${tip.wrong ? ' bad' : ''}`} role="status">
      <i aria-hidden /><p>{tip.text}</p>
      {tip.flip && <button type="button" className="sl-pill" onClick={tip.flip}>{tip.wrong ? 'Show right' : 'Show wrong'}</button>}
    </div>
  );
}

export interface SetLoggerProps {
  /** Takes the place of the set title while a form cue is open. */
  tip?: FormTip | null;
  setNum: number;
  setCount: number;
  weight: number;
  reps: number;
  /** Reps in reserve. 4 means four or more. Undefined until the member picks. */
  rir?: number;
  warmup?: boolean;
  unit: string;
  step: number;
  last?: { weight: number; reps: number };
  /** Today's target from the last session. The set opens on it; tapping "Last" says why. */
  suggestion?: { weight: number; reps: number; reason?: string };
  onWeight: (v: number) => void;
  onReps: (v: number) => void;
  onRir: (v: number) => void;
  onComplete: () => void;
  /** The set is logged: the card only shows, until the next thing takes its place. */
  done?: boolean;
}

export const DEFAULT_RIR = 2;

/** Runs once on press, then again and again while it is held. */
function useHold(act: () => void) {
  const fn = useRef(act); fn.current = act;
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const held = useRef(false);
  const stop = () => clearTimeout(timer.current);
  useEffect(() => stop, []);
  return {
    onPointerDown: () => {
      held.current = false; stop();
      const again = () => { held.current = true; fn.current(); timer.current = setTimeout(again, 90); };
      timer.current = setTimeout(again, 420);
    },
    onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    // A click also comes from the keyboard and screen readers.
    onClick: () => { stop(); if (!held.current) fn.current(); held.current = false; },
  };
}

function StepRow({ label, by, unit, change, children }: { label: string; by: number; unit: string; change: (d: number) => void; children: React.ReactNode }) {
  const down = useHold(() => change(-by)); const up = useHold(() => change(by));
  const tap = (d: number) => { haptic('medium'); change(d); };
  return (
    <div className="sl-row" role="group" aria-label={label}>
      <button type="button" className="sl-round" aria-label={`Less ${unit}, hold to keep going`} {...down}><Minus /></button>
      <button type="button" className="sl-pill" onClick={() => tap(-by)}>−{by}</button>
      <div className="sl-read">{children}</div>
      <button type="button" className="sl-pill" onClick={() => tap(by)}>+{by}</button>
      <button type="button" className="sl-round" aria-label={`More ${unit}, hold to keep going`} {...up}><Plus /></button>
    </div>
  );
}

function Typed({ value, label, decimal, onDone }: { value: number; label: string; decimal?: boolean; onDone: (v: number | null) => void }) {
  const [draft, setDraft] = useState(String(value));
  const done = useRef(false);
  const commit = () => { if (done.current) return; done.current = true; const n = parseFloat(draft.replace(',', '.')); onDone(Number.isNaN(n) ? null : n); };
  return (
    <input
      autoFocus type="text" inputMode={decimal ? 'decimal' : 'numeric'} autoComplete="off" enterKeyHint="done" aria-label={label}
      className="sl-input" value={draft}
      onChange={(e) => setDraft(e.target.value.replace(decimal ? /[^\d.,]/g : /\D/g, ''))}
      onFocus={(e) => e.target.select()} onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') { done.current = true; onDone(null); } }}
    />
  );
}

/** The logging card of the workout screen. Every colour comes from the active theme (.sl-* in globals.css). */
export function SetLogger(p: SetLoggerProps) {
  const { weight, reps, unit, step } = p;
  const max = unit === 'lbs' ? 660 : 300;
  const [typing, setTyping] = useState<'weight' | 'reps' | null>(null);
  const [rolling, setRolling] = useState<number | null>(null);
  const [rirHelp, setRirHelp] = useState(false);
  // The number shown follows the ruler while it moves; the saved one is `weight`.
  const shown = rolling ?? weight;
  const setWeight = (v: number) => { setRolling(null); p.onWeight(tidy(clamp(v, 0, max))); };
  const setReps = (v: number) => p.onReps(clamp(Math.round(v), 1, 999));
  const top = Math.max(20, reps);

  const last = p.last && (
    <button type="button" className="sl-last" aria-label={`Last time ${p.last.weight} ${unit} for ${p.last.reps}. Today's target ${p.suggestion?.weight} ${unit} for ${p.suggestion?.reps}, why?`}
      onClick={() => toast(`Today ${p.suggestion?.weight} ${unit} × ${p.suggestion?.reps}. ${p.suggestion?.reason ?? ''}`.trim(), { id: 'why-weight', duration: 6000 })}>
      Last: {p.last.weight.toFixed(1)} {unit} × {p.last.reps} <Info aria-hidden />
    </button>
  );

  return (
    <section className="sl" aria-label={`Set ${p.setNum} of ${p.setCount}`}>
      <header className="sl-head">
        {p.tip ? <TipLine tip={p.tip} /> : (
          <>
            <b><i aria-hidden />SET {p.setNum} OF {p.setCount}{p.warmup && ' · WARM-UP'}</b>
            {last}
          </>
        )}
      </header>

      <div>
        {/* An open form tip has the title line, so last time goes here. */}
        <div className="sl-label sl-label-row">Weight{p.tip && last}</div>
        <StepRow label="Weight" by={step} unit="weight" change={(d) => setWeight(weight + d)}>
          {typing === 'weight'
            ? <Typed value={weight} decimal label={`Weight in ${unit}`} onDone={(v) => { if (v !== null) setWeight(v); setTyping(null); }} />
            : <button type="button" className={`sl-num${String(shown).length > 4 ? ' long' : ''}`} onClick={() => setTyping('weight')} aria-label={`${weight} ${unit}, type a weight`}>
                {shown % 1 === 0 ? shown : tidy(shown)}<small className="accent">{unit}</small><Pencil aria-hidden />
              </button>}
        </StepRow>
        <WeightRuler value={weight} step={step} max={max} major={unit === 'lbs' ? 20 : 10} unit={unit}
          onRoll={setRolling} onSettle={(v) => { if (v !== weight) p.onWeight(v); }} onRest={() => setRolling(null)} />
      </div>

      <div>
        <p className="sl-label">Reps</p>
        <StepRow label="Reps" by={1} unit="reps" change={(d) => setReps(reps + d)}>
          {typing === 'reps'
            ? <Typed value={reps} label="Reps" onDone={(v) => { if (v !== null) setReps(v); setTyping(null); }} />
            : <button type="button" className="sl-num" onClick={() => setTyping('reps')} aria-label={`${reps} reps, type a number`}>{reps}<small>reps</small></button>}
        </StepRow>
        <div className="sl-track">
          <i aria-hidden>{Array.from({ length: 11 }, (_, k) => <b key={k} />)}</i>
          <input type="range" min={1} max={top} step={1} value={reps} aria-label="Reps"
            style={{ ['--fill' as string]: (reps - 1) / (top - 1) }}
            onChange={(e) => { const v = Number(e.target.value); if (v !== reps) { haptic('light'); p.onReps(v); } }} />
        </div>
      </div>

      {!p.warmup && (
        <div className="relative">
          <p className="sl-label">RIR (Reps in Reserve)
            <button type="button" aria-label="What is RIR?" aria-expanded={rirHelp} onClick={() => setRirHelp((v) => !v)}><Info /></button>
          </p>
          {rirHelp && <p className="sl-help">How many more good reps you had left when you stopped. 0 means none.</p>}
          <div className="sl-seg" role="radiogroup" aria-label="Reps in reserve">
            {[0, 1, 2, 3, 4].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={p.rir === n} data-usual={p.rir === undefined && n === DEFAULT_RIR ? '' : undefined} aria-label={`${n === 4 ? '4 or more' : n} reps in reserve`}
                onClick={() => { if (n !== p.rir) haptic('medium'); p.onRir(n); }}>{n === 4 ? '4+' : n}</button>
            ))}
          </div>
        </div>
      )}

      <button type="button" className="sl-cta" disabled={p.done} onClick={() => { haptic('success'); p.onComplete(); }}>
        <Check aria-hidden /> {p.done ? `Set ${p.setNum} done` : `Complete Set ${p.setNum}`}
      </button>
    </section>
  );
}
