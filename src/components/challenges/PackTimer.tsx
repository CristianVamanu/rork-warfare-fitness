'use client';

/**
 * The full-screen timer for a pack counted in time (a plank, cold water).
 * It works like the workout screen's: "Get ready" counts down first so the
 * member can put the phone down and get into position, then the hold runs
 * in a ring with a beep on the last seconds. Someone who drops can pause,
 * rest and finish the time. Reaching zero calls onDone; if saving fails the
 * member can try again without doing the hold twice.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Pause, Play, X } from 'lucide-react';
import { lockScroll } from '@/lib/scrollLock';
import { primeBeep, beepTick, beepGo, beepDone } from '@/lib/countdownBeep';
import { clock } from '@/lib/challengeDemo';
import s from './play.module.css';

export const READY_SECONDS = 10;
const RESUME_SECONDS = 3;
const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch { /* not supported */ } };

export function PackTimer({ title, seconds, onDone, onClose }: {
  title: string; seconds: number;
  /** Logs the pack. False when it could not be saved. */
  onDone: () => Promise<boolean>;
  onClose: () => void;
}) {
  const [phase, setPhase] = useState<'ready' | 'run' | 'paused' | 'done'>('ready');
  const [ready, setReady] = useState(READY_SECONDS);
  const [left, setLeft] = useState(seconds);
  const [failed, setFailed] = useState(false);
  const readyFrom = useRef(READY_SECONDS);
  const msLeft = useRef(seconds * 1000);
  const finish = useRef(onDone); finish.current = onDone;
  const primary = useRef<HTMLButtonElement>(null);

  useEffect(() => lockScroll(), []);
  useEffect(() => { primary.current?.focus({ preventScroll: true }); }, [phase]);
  const save = useCallback(async () => { setFailed(false); if (!(await finish.current())) setFailed(true); }, []);

  // The screen stays on for the whole hold, also after switching away and back.
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null, dead = false;
    const wl = (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock;
    const take = () => { if (document.visibilityState === 'visible') wl?.request('screen').then((l) => { if (dead) void l.release().catch(() => {}); else lock = l; }).catch(() => {}); };
    take(); document.addEventListener('visibilitychange', take);
    return () => { dead = true; document.removeEventListener('visibilitychange', take); void lock?.release().catch(() => {}); };
  }, []);

  // Both counts read the clock, so a phone that slows the page down still ends on time.
  useEffect(() => {
    if (phase !== 'ready') return;
    const until = Date.now() + readyFrom.current * 1000; let shown = readyFrom.current;
    setReady(shown); beepTick(); buzz(40);
    const t = setInterval(() => {
      const n = Math.ceil((until - Date.now()) / 1000);
      if (n <= 0) { clearInterval(t); setPhase('run'); } else if (n !== shown) { shown = n; setReady(n); beepTick(); buzz(40); }
    }, 100);
    return () => clearInterval(t);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'run') return;
    beepGo(); buzz(180);
    const end = Date.now() + msLeft.current; let shown = Math.ceil(msLeft.current / 1000);
    const t = setInterval(() => {
      msLeft.current = Math.max(0, end - Date.now());
      const n = Math.ceil(msLeft.current / 1000);
      if (n !== shown) { shown = n; setLeft(n); if (n > 0 && n <= 3) { beepTick(); buzz(40); } }
      if (n <= 0) { clearInterval(t); beepDone(); buzz([80, 50, 80, 50, 220]); setPhase('done'); void save(); }
    }, 100);
    return () => clearInterval(t);
  }, [phase, save]);

  const R = 100, C = 2 * Math.PI * R;
  const part = phase === 'ready' ? ready / readyFrom.current : phase === 'done' ? 1 : left / seconds;
  const big = phase === 'ready' ? String(ready) : clock(left);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`${title} timer`} data-phase={phase} className={`${s.screen} ${phase === 'run' ? s.live : ''}`}>
      <button type="button" className={s.close} aria-label="Stop the timer" onClick={onClose}><X aria-hidden /></button>
      <p className={s.kicker}>{phase === 'ready' ? 'Get ready' : phase === 'run' ? 'Hold it' : phase === 'paused' ? 'Paused' : 'Time'}</p>
      <h2 className={s.title}>{title}</h2>
      <p className={s.sub}>{phase === 'ready' ? `${clock(seconds)}${seconds < 60 ? ' seconds' : ''}. Put the phone down and get into position.` : phase === 'run' ? (left <= seconds / 2 && left > 3 ? 'Past halfway. Stay with it.' : 'Breathe. Do not let go.') : phase === 'paused' ? 'Rest a moment, then finish the time.' : failed ? 'It did not save. Check your signal and try again.' : 'Saving your day…'}</p>
      <div className={s.ring}>
        <svg viewBox="0 0 224 224" aria-hidden>
          <circle cx="112" cy="112" r={R} className={s.track} />
          <circle cx="112" cy="112" r={R} className={s.bar} strokeDasharray={C} strokeDashoffset={C * (1 - part)} />
        </svg>
        {phase === 'done' ? <Check className={s.tick} strokeWidth={3} aria-hidden /> : <span key={phase === 'ready' ? ready : 'run'} role="timer" className={`${s.count} ${phase === 'ready' ? s.pop : ''} ${big.length > 3 ? s.long : ''}`}>{big}</span>}
      </div>
      <div className={s.actions}>
        {phase === 'ready' && <><button type="button" className={s.quiet} onClick={onClose}>Cancel</button><button ref={primary} type="button" className={s.main} onClick={() => { primeBeep(); setPhase('run'); }}>Start now</button></>}
        {phase === 'run' && <button ref={primary} type="button" className={s.quiet} onClick={() => setPhase('paused')}><Pause aria-hidden /> I dropped, pause</button>}
        {phase === 'paused' && <><button type="button" className={s.quiet} onClick={onClose}>Stop</button><button ref={primary} type="button" className={s.main} onClick={() => { primeBeep(); readyFrom.current = RESUME_SECONDS; setPhase('ready'); }}><Play aria-hidden /> Carry on</button></>}
        {phase === 'done' && failed && <button ref={primary} type="button" className={s.main} onClick={() => void save()}>Save it again</button>}
      </div>
    </div>, document.body);
}
