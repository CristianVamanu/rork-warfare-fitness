'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronLeft, ChevronRight, Pencil, Users } from 'lucide-react';
import { trackEvent } from '@/lib/analytics';
import { dateAfter, gateAt, type FlyStage, type ProgramFly as Fly } from '@/lib/programFly';
import type { ProgramFaq } from '@/lib/programMarketing';
import { Round } from '@/components/landing/ScrollBullet';
import { ProgramCta } from './ProgramLandingClient';
import swipe from './swipe.module.css';
import s from './fly.module.css';

/**
 * A program page you fly through: one gate per step, from today to the day
 * the reader finishes.
 *
 * It is ordinary page scrolling. The stage is sticky, each gate is a snap
 * point in the track behind it, and the scroll position decides how far the
 * reader has flown, so swipes stay native on phones and the footer is where a
 * footer belongs. Every gate is in the server's HTML; the script only moves them.
 */

/** Page scroll between two gates, in px. Also --step in fly.module.css. */
const STEP = 360;
const NAME_KEY = 'wf:fly-name';

type Sex = 'male' | 'female';

export interface ProgramFlyProps {
  id: string;
  /** Full name, the page's h1. */
  name: string;
  crest: string | null;
  hook: string;
  /** ["Beginner", "12 weeks", "4 days a week"] */
  facts: string[];
  requirement: string;
  honest: string;
  equipment: string[];
  faq: ProgramFaq[];
  fly: Fly;
  light: [string, string];
  referrerName: string | null;
  /** The quiz for this program; `&sex=` is added once the reader has picked. */
  href: string;
  /** Set for programs written for one sex, so the reader does not have to pick. */
  sex: Sex | null;
  ctaLabel: string;
  disclosure: string;
  /** The server's date, "2026-12-24", so the first paint already shows a finish date. */
  today: string;
  nav: React.ReactNode;
}

const Checks = ({ items }: { items: string[] }) => (
  <ul className={s.checks}>{items.map((t) => <li key={t}><Check aria-hidden />{t}</li>)}</ul>
);

/** A gate's text. When it is longer than the gate, a bullet down the side shows there is more and how far along you are. */
function GateBody({ first, children }: { first: boolean; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null), rail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const n = box.current, r = rail.current;
    if (!n || !r) return;
    const paint = () => {
      const more = n.scrollHeight - n.clientHeight, p = more > 4 ? Math.min(1, Math.max(0, n.scrollTop / more)) : 0;
      r.classList.toggle(s.more, more > 4);
      r.style.setProperty('--p', String(p));
    };
    paint();
    n.addEventListener('scroll', paint, { passive: true });
    // An opened answer makes the text longer.
    n.addEventListener('toggle', paint, true);
    const size = new ResizeObserver(paint);
    size.observe(n);
    return () => { n.removeEventListener('scroll', paint); n.removeEventListener('toggle', paint, true); size.disconnect(); };
  }, []);
  return (
    <>
      <div ref={box} data-scroll className={first ? `${s.in} ${s.first}` : s.in}>{children}</div>
      <div ref={rail} aria-hidden className={s.rail}><i /><span><Round /></span></div>
    </>
  );
}

export function ProgramFly(p: ProgramFlyProps) {
  const { fly } = p;
  const track = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [at, setAt] = useState(0);
  const [sex, setSex] = useState<Sex | null>(p.sex);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(false);
  const [start, setStart] = useState(() => { const [y, m, d] = p.today.split('-').map(Number); return new Date(y, m - 1, d); });
  // The reader's own date and saved name exist only in their browser.
  useEffect(() => {
    setStart(new Date());
    try { setName(sessionStorage.getItem(NAME_KEY) ?? ''); } catch { /* private mode */ }
  }, []);
  const saveName = (v: string) => {
    const next = v.trim().slice(0, 12);
    setName(next); setEditing(false);
    try { sessionStorage.setItem(NAME_KEY, next); } catch { /* private mode */ }
  };

  const count = fly.stages.length + 6;
  const go = useCallback((to: number) => {
    const el = track.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const i = Math.max(0, to);
    // One stop past the last gate is the footer.
    const y = i >= count ? document.documentElement.scrollHeight : top + i * STEP;
    window.scrollTo({ top: y, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }, [count]);

  useEffect(() => {
    const el = track.current, cv = canvas.current;
    if (!el || !cv) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const gates = Array.from(el.querySelectorAll<HTMLElement>('[data-gate]'));
    const html = document.documentElement;
    const snapWas = html.style.scrollSnapType;
    html.style.scrollSnapType = 'y mandatory';

    const where = () => -el.getBoundingClientRect().top / STEP;
    const clamp = (v: number) => Math.max(0, Math.min(count - 1, v));
    // Where the last key, wheel turn or button is heading, so quick presses add up.
    let heading = 0, headed = 0;
    const turn = (d: number) => {
      const now = performance.now();
      const footer = where() > count - 1 + 0.05 ? count : null;
      const from = now - headed < 700 ? heading : footer ?? Math.round(clamp(where()));
      heading = Math.max(0, Math.min(count, from + d)); headed = now;
      go(heading);
    };

    let z = clamp(where()), shown = -1, raf = 0, last = 0;
    const place = () => {
      gates.forEach((g, i) => { for (const [k, v] of Object.entries(gateAt(i, z, still))) k.startsWith('--') ? g.style.setProperty(k, String(v)) : (g.style[k as 'transform'] = String(v)); });
      const now = Math.round(z);
      if (now !== shown) { shown = now; setAt(now); }
    };
    const sparks = still ? null : flyingPast(cv);
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const to = clamp(where()), was = z;
      z = still ? to : z + (to - z) * (1 - Math.exp(-dt * 6));
      if (Math.abs(to - z) < 0.0005) z = to;
      if (z !== was) place();
      if (el.getBoundingClientRect().bottom > 0) sparks?.(dt, ((z - was) / Math.max(dt, 0.001)) * 0.55);
    };
    place();
    raf = requestAnimationFrame(tick);

    // A mouse wheel moves one gate per turn. A trackpad keeps sending events
    // after the fingers lift, so only a new push counts.
    let turned = -1000, lastEvent = -1000, lastSize = 0;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || !(e.target instanceof Element) || !el.parentElement?.contains(e.target) || e.target.closest('nav')) return;
      const box = e.target.closest<HTMLElement>('[data-scroll]');
      if (box && box.scrollHeight > box.clientHeight + 4 && (e.deltaY > 0 ? box.scrollTop + box.clientHeight < box.scrollHeight - 2 : box.scrollTop > 1)) return;
      e.preventDefault();
      // The event's own time: on a busy page events arrive late and bunched.
      const now = e.timeStamp, size = Math.abs(e.deltaY);
      const push = now - lastEvent > 160 || size > lastSize * 1.5 || now - turned > 900;
      lastEvent = now; lastSize = size;
      if (size < 4 || !push || now - turned < 450) return;
      turned = now;
      turn(Math.sign(e.deltaY));
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target instanceof HTMLElement && e.target.closest('input, textarea, select'))) return;
      // Left to the browser, these can stop at a gate on the way.
      if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); heading = e.key === 'Home' ? 0 : count; headed = performance.now(); go(heading); return; }
      const d = ({ ArrowDown: 1, ArrowRight: 1, PageDown: 1, ArrowUp: -1, ArrowLeft: -1, PageUp: -1 } as Record<string, number>)[e.key];
      if (!d) return;
      e.preventDefault();
      turn(d);
    };
    // Swiping sideways also moves one gate; up and down is the page's own scroll.
    let touch: { x: number; y: number } | null = null;
    const onTouchStart = (e: TouchEvent) => { touch = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; };
    const onTouchEnd = (e: TouchEvent) => {
      if (!touch) return;
      const dx = touch.x - e.changedTouches[0].clientX, dy = touch.y - e.changedTouches[0].clientY;
      touch = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 2) turn(Math.sign(dx));
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      html.style.scrollSnapType = snapWas;
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, [count, go]);

  const finish = dateAfter(start, fly.weeks);
  const rest = 7 - fly.daysPerWeek;
  const stage = (g: FlyStage) => (
    <>
      <p className={s.when}>{g.weeks}, {dateAfter(start, g.startWeek - 1, 'short')} to {dateAfter(start, g.endWeek, 'short')}</p>
      <h2 className={s.head}>{g.name}</h2>
      <dl className={s.count}>
        <div><dt>sessions here</dt><dd>{g.sessions}</dd></div>
        <div><dt>done by the end</dt><dd>{g.done}</dd></div>
      </dl>
      <div className={s.days} role="img" aria-label={`${fly.daysPerWeek} training days and ${rest} rest days a week`}>
        {Array.from({ length: 7 }, (_, i) => <i key={i} className={i < fly.daysPerWeek ? s.on : undefined} />)}
        <span>{fly.daysPerWeek} days on, {rest} off</span>
      </div>
      <p>{g.line}</p>
      {g.outcome && <p className={s.gain}>{g.outcome}</p>}
    </>
  );

  const gates = [
    <>
      {p.referrerName && <p className={s.ref}><Users aria-hidden /> {p.referrerName} is training on this. Join them.</p>}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {p.crest && <img src={p.crest} alt="" className={s.crest} width={200} height={200} fetchPriority="high" />}
      <h1 className={s.when}>{p.name}</h1>
      <div className={`${s.head} ${s.you}`} style={{ '--len': (name || 'You').length } as React.CSSProperties}>
        {editing
          ? <input autoFocus maxLength={12} autoComplete="off" aria-label="Your name" placeholder="Your name" defaultValue={name}
              onBlur={(e) => saveName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
          : <button type="button" className={s.name} onClick={() => setEditing(true)} aria-label={`${name || 'You'} by ${finish}. Put your name here`}>{name || 'You'} by<Pencil aria-hidden /></button>}
        <span className={s.gold}>{finish}</span>
      </div>
      <p>{p.hook}</p>
      <p className={s.facts}>{p.facts.map((f, i) => <Fragment key={f}><span>{f}{i < p.facts.length - 1 && ','}</span>{' '}</Fragment>)}</p>
      {!p.sex && (
        <div className={s.sex} role="group" aria-label="You are">
          {(['male', 'female'] as const).map((x) => (
            <button key={x} type="button" aria-pressed={sex === x} className={sex === x ? s.on : undefined} onClick={() => setSex(sex === x ? null : x)}>{x === 'male' ? 'Male' : 'Female'}</button>
          ))}
        </div>
      )}
    </>,
    <>
      <p className={s.when}>Today</p>
      <h2 className={s.head}>Is this you?</h2>
      <p>{p.requirement}</p>
      <p>{p.honest}</p>
      {fly.brief && <details className={s.brief}><summary>Read the full program brief</summary><p>{fly.brief}</p></details>}
    </>,
    <>
      <p className={s.when}>Before you start</p>
      <h2 className={s.head}>What you bring</h2>
      <ul className={s.kit}>{p.equipment.map((e) => <li key={e}>{e.replace('Nothing — bodyweight only', 'Nothing, just your body')}</li>)}</ul>
      <p>Something missing? The app swaps the exercise for you.</p>
    </>,
    <>
      <p className={s.when}>What we bring</p>
      <h2 className={s.head}>Your plan, in your pocket</h2>
      <Checks items={['Every session written out for you, in order', 'Weights and reps that go up when you are ready', 'Calories and macros for your body and goal', 'A coach report on your week']} />
    </>,
    ...fly.stages.map(stage),
    <>
      <p className={s.when}>{finish}</p>
      <h2 className={`${s.head} ${s.big}`}>{name || 'You'},<span className={s.gold}>{fly.totalSessions} sessions later</span></h2>
      <Checks items={fly.outcomes} />
      {fly.ongoing && <p className={s.gain}>Then it starts again, with your new weights.</p>}
    </>,
    <>
      <p className={s.when}>Before you go</p>
      <h2 className={s.head}>You might ask</h2>
      <div className={s.faq}>
        {p.faq.map((f, i) => (
          <details key={f.q} onToggle={(e) => { if (e.currentTarget.open) trackEvent('ProgramFaqOpen', { program: p.id, question: i + 1 }); }}>
            <summary>{f.q}<ChevronDown aria-hidden /></summary>
            <p>{f.a}</p>
          </details>
        ))}
      </div>
    </>,
  ];

  const first = useMemo(() => Array.from({ length: count }, (_, i) => ({ ...gateAt(i, 0), zIndex: count - i }) as React.CSSProperties), [count]);

  return (
    <main ref={track} className={s.track} style={{ '--n': count - 1, '--c': p.light[0], '--c2': p.light[1] } as React.CSSProperties}>
      <noscript><style>{'[data-gate]{position:relative!important;visibility:visible!important;transform:none!important;opacity:1!important;margin:16px auto!important;height:auto!important;--in:1!important}[data-stage]{position:relative!important;height:auto!important;overflow:visible!important}'}</style></noscript>
      {gates.map((_, i) => <span key={i} aria-hidden className={s.stop} style={{ top: i * STEP }} />)}
      <div data-stage className={s.stage}>
        <div aria-hidden className={swipe.light} />
        <canvas ref={canvas} aria-hidden className={s.sparks} />
        <div className={s.nav}>{p.nav}</div>
        <div className={s.sky}>
          {gates.map((g, i) => (
            <section key={i} data-gate className={s.gate} style={first[i]}>
              <GateBody first={i === 0}>{g}</GateBody>
            </section>
          ))}
        </div>
        <div className={s.foot}>
          <div className={s.steps}>
            <button type="button" aria-label="Back" disabled={at === 0} onClick={() => go(at - 1)}><ChevronLeft aria-hidden /></button>
            <div className={s.bar} role="img" aria-label={`Step ${at + 1} of ${count}`}>{gates.map((_, i) => <i key={i} className={i <= at ? s.on : undefined} />)}</div>
            <button type="button" aria-label="Forward" onClick={() => go(at + 1)}><ChevronRight aria-hidden /></button>
          </div>
          <ProgramCta href={sex ? `${p.href}&sex=${sex}` : p.href} placement={sex ? `sticky-${sex}` : 'sticky'} program={p.id} className={swipe.cta}>{p.ctaLabel}</ProgramCta>
          <p className={s.note}>{p.disclosure}</p>
        </div>
      </div>
    </main>
  );
}

/** Sparks that drift toward the reader and streak past while they fly. Returns the frame step. */
function flyingPast(cv: HTMLCanvasElement) {
  const x = cv.getContext('2d');
  if (!x) return null;
  const list = Array.from({ length: window.innerWidth >= 900 ? 110 : 60 }, () => ({ a: Math.random() * 6.28, r: 0.1 + Math.random() * 1.1, z: Math.random(), v: 0.4 + Math.random() }));
  return (dt: number, speed: number) => {
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const w = Math.round(cv.offsetWidth * dpr), h = Math.round(cv.offsetHeight * dpr);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    x.clearRect(0, 0, w, h);
    x.globalCompositeOperation = 'lighter'; x.lineCap = 'round';
    for (const e of list) {
      e.z -= (0.035 * e.v + Math.abs(speed) * 0.5) * dt * (speed < 0 ? -1 : 1);
      if (e.z <= 0.03) e.z = 1; else if (e.z > 1) e.z = 0.04;
      const near = 0.22 / e.z, tail = 0.22 / (e.z + 0.012 + Math.abs(speed) * 0.03);
      const cx = Math.cos(e.a) * e.r * w, cy = Math.sin(e.a) * e.r * h;
      x.strokeStyle = `rgba(255,${Math.round(150 + e.v * 50)},70,${Math.min(1, (1 - e.z) * 1.3)})`;
      x.lineWidth = Math.min(5, 0.7 / e.z) * dpr;
      x.beginPath(); x.moveTo(w / 2 + cx * near, h * 0.45 + cy * near); x.lineTo(w / 2 + cx * tail, h * 0.45 + cy * tail); x.stroke();
    }
  };
}
