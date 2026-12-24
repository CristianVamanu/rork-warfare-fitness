'use client';

/**
 * /start: question one of the quiz, as an ad landing page. Five goal cards on
 * a ring. A tap picks one (and brings it to the front); from then on the card
 * in front is the pick, so what glows is always what is sent. The button opens
 * the quiz at its second question with that goal (onboarding/page.tsx reads
 * ?goal= and ?next=1 and saves it with the other answers).
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Dumbbell, Flame, HeartPulse, Loader2, RefreshCw, Zap } from 'lucide-react';
import { useRing } from '@/components/public/ProgramRing';
import { ringOffset } from '@/lib/freePlanPick';
import { isLightTheme } from '@/lib/theme';
import { useVisit } from './AdLanders';
import s from './startGoal.module.css';

// Same values as the quiz's own goal step (onboarding/page.tsx).
const GOALS = [
  { goal: 'lose-fat', label: 'Lose fat', sub: 'Burn fat, keep the muscle you have.', Icon: Flame },
  { goal: 'build-muscle', label: 'Build muscle', sub: 'Add size, strength and shape.', Icon: Dumbbell },
  { goal: 'recomposition', label: 'Get lean & toned', sub: 'Lose body fat while you build lean muscle.', Icon: RefreshCw },
  { goal: 'strength', label: 'Get stronger', sub: 'Lift more and own your big lifts.', Icon: Zap },
  { goal: 'military-prep', label: 'Improve my fitness', sub: 'Run further, do more push-ups and pull-ups.', Icon: HeartPulse },
];
const N = GOALS.length;
const START = 1;
const KEPT = 'wf.start.goal';

/** Where a card sits `d` places from the front. The last ones fade as they pass round the back. */
function pose(d: number) {
  const a = Math.abs(d), side = Math.sign(d), near = Math.min(1, a), far = Math.max(0, a - 1);
  return {
    visibility: a > 2.45 ? 'hidden' : 'visible',
    zIndex: 50 - Math.round(a * 8),
    opacity: Math.max(0, Math.min(1, (2.45 - a) * 3)),
    transform: `translateX(calc(var(--w) * ${(side * (near * 1.03 + far * 1.02)).toFixed(4)})) translateZ(${(-near * 70 - far * 60).toFixed(1)}px) rotateY(${(-side * (near * 16 + far * 7)).toFixed(2)}deg)`,
    filter: 'none',
  };
}

export function StartGoal({ note, programs }: { note: string; programs: number }) {
  useVisit('quiz');
  const router = useRouter();
  const [pick, setPick] = useState<number | null>(null);
  const [going, go] = useTransition();
  const form = useRef<HTMLFormElement>(null);

  const keep = useCallback((i: number) => {
    setPick(i);
    try { sessionStorage.setItem(KEPT, GOALS[i].goal); } catch { /* private mode */ }
  }, []);
  // Once something is picked, swiping changes the pick.
  const onTurn = useCallback((i: number) => { if (pick !== null && pick !== i) keep(i); }, [pick, keep]);
  const { ref, front, moved, turn } = useRing(N, 'goals', { wraps: true, start: START, pose, onTurn });

  const choose = (i: number) => { keep(i); turn(Math.round(ringOffset(i, front, N, true))); };

  // Coming back from the quiz (or a tap before the page woke up): the same card is still picked.
  useEffect(() => {
    router.prefetch('/onboarding');
    let goal = new FormData(form.current!).get('goal') as string | null;
    try { goal ??= sessionStorage.getItem(KEPT); } catch { /* private mode */ }
    const i = GOALS.findIndex((g) => g.goal === goal);
    if (i < 0) return;
    const t = setTimeout(() => { setPick(i); turn(Math.round(ringOffset(i, START, N, true))); }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A member's saved light theme shows here too. The script in the root layout sets
  // this before the first paint; this covers arriving from another page of the site.
  useEffect(() => {
    const d = document.documentElement;
    try { d.toggleAttribute('data-start-light', isLightTheme(localStorage.getItem('theme'))); } catch { /* private mode */ }
    return () => d.removeAttribute('data-start-light');
  }, []);

  const picked = pick === null ? null : GOALS[pick];
  return (
    <main className={s.page}>
      <header className={s.top}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo-wf-600.webp" alt="Warfare Fitness" className={s.logo} width={600} height={101} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo-wf-light.webp" alt="" aria-hidden className={s.logoLight} width={920} height={155} loading="lazy" />
        <p className={s.step}><span>Step 1 <em>· takes about 2 minutes</em></span><i aria-hidden /></p>
        <Link href="/login">Sign in</Link>
      </header>

      <div className={s.intro}>
        <p className={s.eye}><span>Define your goal</span><span>Your fitness. Your mission.</span></p>
        <h1 id="start-h">What&apos;s your <b>main goal?</b></h1>
        <p className={s.sub}>Pick one. We&apos;ll build your training plan and calorie target around it.</p>
      </div>

      <form ref={form} action="/onboarding" className={s.form}
        onSubmit={(e) => {
          e.preventDefault();
          if (picked && !going) go(() => router.push(`/onboarding?goal=${picked.goal}&next=1`));
        }}>
        <input type="hidden" name="next" value="1" />
        <div className={s.stage}>
          <button type="button" className={s.arrow} aria-label="Previous goal" onClick={() => turn(-1)}><ChevronLeft aria-hidden /></button>
          <div ref={ref} className={s.ring} role="radiogroup" aria-labelledby="start-h">
            {GOALS.map(({ goal, label, sub, Icon }, i) => (
              <label key={goal} className={`${s.card} ${i === front ? s.front : ''}`} style={pose(ringOffset(i, START, N, true)) as React.CSSProperties}
                onClick={(e) => { if (moved.current) { e.preventDefault(); moved.current = false; } }}>
                <input type="radio" name="goal" value={goal} checked={pick === i} onChange={() => choose(i)} />
                <span className={s.face}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/landing/goals/${goal}-2.webp`} alt="" draggable={false} fetchPriority={i === START ? 'high' : 'auto'} />
                  <span className={s.text}><Icon aria-hidden className={Icon === Dumbbell ? s.level : undefined} /><b>{label}</b><small>{sub}</small></span>
                </span>
                <span className={s.mark} aria-hidden><Check /></span>
              </label>
            ))}
          </div>
          <button type="button" className={s.arrow} aria-label="Next goal" onClick={() => turn(1)}><ChevronRight aria-hidden /></button>
        </div>
        <div className={s.dots}>
          {GOALS.map(({ goal, label }, i) => <button key={goal} type="button" aria-label={`Show ${label}`} aria-current={i === front} onClick={() => turn(Math.round(ringOffset(i, front, N, true)))} />)}
        </div>

        <div className={s.dock}>
          <p className={s.chosen} aria-live="polite">{picked ? <><Check aria-hidden /> Your goal: <b>{picked.label}</b></> : 'Tap a card to pick your goal'}</p>
          <button type="submit" className={s.cta} disabled={!picked} aria-busy={going}>
            {going ? <><Loader2 aria-hidden className={s.spin} /> Opening your plan</> : <>Build my training plan <ArrowRight aria-hidden /></>}
          </button>
          <p className={s.note}>{note}</p>
        </div>
      </form>

      <p className={s.motto}>Your plan. Your goal. Your results.</p>
      <dl className={s.facts}>
        {[[String(programs), 'Training programs'], ['600+', 'Exercise videos'], ['2 min', 'To build your plan']].map(([n, l]) => <div key={l}><dt>{l}</dt><dd>{n}</dd></div>)}
      </dl>
      <p className={s.legal}>
        By continuing you agree to our <Link href="/terms">Terms</Link> and acknowledge our <Link href="/privacy">Privacy Policy</Link>.
        This site does not provide medical advice. Check with a healthcare professional about any health concerns before starting.
      </p>
    </main>
  );
}
