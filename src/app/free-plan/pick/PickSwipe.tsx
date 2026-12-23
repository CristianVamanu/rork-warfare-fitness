'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { pickFilters, ringOffset, type PickCard, type PickTag } from '@/lib/freePlanPick';
import s from './pick.module.css';

/**
 * The swipe chooser: one screen, one ring of cards, one button that always
 * names the card in front. Tapping it asks for the email in a dialog, so the
 * visitor never leaves the page they arrived on.
 *
 * The ring is moved by writing styles straight to the cards each frame; React
 * only re-renders when the front card changes. Every card is also a normal
 * link to that program's own page, so the page works before (or without) the
 * script.
 */

/** The light behind the ring, by kind of program. First match wins. */
const LIGHT: [PickTag, string, string][] = [
  ['women', '#d9489a', '#5a2bb0'], ['army', '#4f9a5a', '#1d4f6e'], ['muscle', '#e0342b', '#5b1a8a'],
  ['fat', '#ff6a1f', '#8a1f5c'], ['home', '#ff9d2e', '#7a3010'], ['beginner', '#ffb02e', '#a03a12'],
];
const lightOf = (c: PickCard): [string, string] => {
  const l = LIGHT.find(([t]) => c.tags.includes(t));
  return l ? [l[1], l[2]] : ['#7d5cff', '#b8401c'];
};
const wrapsAt = (n: number) => n > 6;
const startAt = (n: number) => (wrapsAt(n) ? 0 : Math.floor((n - 1) / 2));

/** Where a card sits `d` places from the front. Widths in CSS units, so the server can draw it too. */
function cardStyle(d: number) {
  const a = Math.abs(d), side = Math.sign(d), near = Math.min(1, a), far = Math.max(0, a - 1);
  return {
    visibility: (a > 3.6 ? 'hidden' : 'visible') as 'hidden' | 'visible',
    zIndex: 50 - Math.round(a * 8),
    transform: `translateX(calc(var(--w) * ${(side * (near * 0.86 + far * 0.66)).toFixed(4)})) translateZ(${(-near * 90 - far * 70).toFixed(1)}px) rotateY(${(-side * near * 36).toFixed(2)}deg)`,
    filter: `brightness(${Math.max(0.2, 1 - near * 0.38 - far * 0.14).toFixed(3)})`,
    sheen: `${(50 - d * 55).toFixed(1)}%`,
  };
}

export function PickSwipe({ cards, days, appName, logoUrl }: { cards: PickCard[]; days: number; appName: string; logoUrl: string }) {
  const filters = useMemo(() => pickFilters(cards), [cards]);
  const [filter, setFilter] = useState<string>('all');
  const list = useMemo(() => (filter === 'all' ? cards : cards.filter((c) => c.tags.includes(filter as PickTag))), [cards, filter]);
  const n = list.length;
  const wraps = wrapsAt(n);
  const [front, setFront] = useState(() => startAt(cards.length));
  const active = list[front] ?? list[0];

  const ring = useRef<HTMLDivElement>(null);
  const pos = useRef(startAt(cards.length));
  const goal = useRef(startAt(cards.length));
  const raf = useRef(0);
  const calm = useRef(false);

  const draw = useCallback(() => {
    const els = ring.current?.children;
    if (!els) return;
    for (let i = 0; i < els.length; i++) {
      const st = cardStyle(ringOffset(i, pos.current, n, wraps));
      const el = els[i] as HTMLElement;
      el.style.visibility = st.visibility;
      el.style.zIndex = String(st.zIndex);
      el.style.transform = st.transform;
      el.style.filter = st.filter;
      el.style.setProperty('--s', st.sheen);
    }
    setFront(((Math.round(pos.current) % n) + n) % n);
  }, [n, wraps]);

  const stop = () => { cancelAnimationFrame(raf.current); raf.current = 0; };
  const turnTo = useCallback((to: number) => {
    goal.current = wraps ? to : Math.max(0, Math.min(n - 1, to));
    if (raf.current) return;
    const step = () => {
      const d = goal.current - pos.current;
      if (calm.current || Math.abs(d) < 0.002) { raf.current = 0; pos.current = goal.current; draw(); return; }
      pos.current += d * 0.14;
      draw();
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  }, [draw, n, wraps]);

  // First load and every filter change: the cards turn into place.
  useEffect(() => {
    calm.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const at = startAt(n);
    pos.current = calm.current ? at : at - (wraps ? 3 : Math.min(1, n - 1));
    draw();
    turnTo(at);
    return stop;
  }, [draw, turnTo, n, wraps, filter]);

  // Drag, swipe, trackpad.
  const moved = useRef(false);
  useEffect(() => {
    const el = ring.current;
    if (!el) return;
    let startX: number | null = null, startPos = 0, lastX = 0, lastT = 0, speed = 0, wheel = 0;
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      startX = lastX = e.clientX; startPos = pos.current; lastT = e.timeStamp; speed = 0; moved.current = false;
    };
    const move = (e: PointerEvent) => {
      if (startX === null) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 6) moved.current = true;
      if (!moved.current) return;
      speed = (e.clientX - lastX) / Math.max(1, e.timeStamp - lastT);
      lastX = e.clientX; lastT = e.timeStamp;
      stop();
      const width = (el.firstElementChild as HTMLElement | null)?.offsetWidth || 250;
      const p = startPos - dx / (width * 0.86);
      pos.current = wraps ? p : Math.max(-0.3, Math.min(n - 0.7, p));
      draw();
    };
    const up = () => {
      if (startX === null) return;
      startX = null;
      if (!moved.current) return;
      let to = Math.round(pos.current - speed * 0.9);
      if (to === Math.round(startPos) && Math.abs(pos.current - startPos) > 0.15) to += Math.sign(pos.current - startPos);
      turnTo(to);
    };
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      wheel += e.deltaX;
      if (Math.abs(wheel) > 70) { turnTo(Math.round(goal.current) + Math.sign(wheel)); wheel = 0; }
    };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', onWheel);
    };
    // `filter` too: each filter mounts a new ring, even when it holds as many cards.
  }, [draw, turnTo, n, wraps, filter]);

  // The sign-up.
  const dialog = useRef<HTMLDialogElement>(null);
  const [email, setEmail] = useState('');
  const [tips, setTips] = useState(false);
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'already'>('idle');
  const [error, setError] = useState<string | null>(null);
  const ask = () => { if (state !== 'sending') { setState('idle'); setError(null); } dialog.current?.showModal(); };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (state === 'sending') return;
    const addr = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(addr)) { setError('That does not look like an email address.'); return; }
    setError(null);
    setState('sending');
    let problem = 'Could not send it just now. Try again in a moment.';
    try {
      let timezone: string | undefined;
      try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* the server falls back to UTC */ }
      const res = await fetch('/api/public/free-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: addr, marketingOptIn: tips, programId: active.id, timezone }),
      });
      if (res.status === 429) problem = 'Too many tries. Give it a few minutes.';
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) { setState(data.already ? 'already' : 'done'); return; }
    } catch { /* offline: same message */ }
    setError(problem);
    setState('idle');
  }

  const [c1, c2] = lightOf(active);
  const finished = state === 'done' || state === 'already';

  return (
    <main className={s.page}>
      <div key={c1} aria-hidden className={s.light} style={{ '--c': c1, '--c2': c2 } as React.CSSProperties} />
      <Embers />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <Link href="/" className={s.home}><img src={logoUrl} alt={appName} className={s.logo} /></Link>
      <h1 className={s.title}><span>Swipe to your</span> <span className={s.gold}>{days === 7 ? 'first free week' : `free ${days} days`}</span></h1>
      <p className={s.sub}>Pick a program. We email you the workouts, one day at a time.</p>

      <div className={s.filters} role="group" aria-label="Show programs for">
        {filters.map((f) => (
          <button key={f.key} type="button" aria-pressed={filter === f.key} className={filter === f.key ? s.on : undefined} onClick={() => setFilter(f.key)}>{f.label}</button>
        ))}
      </div>

      <div
        key={filter} ref={ring} className={s.ring} tabIndex={0} role="group" aria-label="Programs. Use the left and right arrow keys."
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); turnTo(Math.round(goal.current) + (e.key === 'ArrowLeft' ? -1 : 1)); }
          if (e.key === 'Enter' && e.target === e.currentTarget) { e.preventDefault(); ask(); }
        }}
      >
        {list.map((c, i) => {
          const { sheen, ...st } = cardStyle(ringOffset(i, startAt(n), n, wraps));
          return (
            <a
              key={c.id} href={c.href} draggable={false} tabIndex={-1} aria-label={`${c.name}. ${c.line}. ${c.meta}`}
              className={`${s.card} ${i === front ? s.front : ''}`}
              style={{ ...st, '--s': sheen, '--c': lightOf(c)[0] } as React.CSSProperties}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                e.preventDefault();
                if (moved.current) { moved.current = false; return; }
                const d = Math.round(ringOffset(i, front, n, wraps));
                if (d === 0) ask(); else turnTo(Math.round(goal.current) + d);
              }}
            >
              <span className={s.face}>
                {c.imageUrl
                  ? <Image src={c.imageUrl} alt="" fill sizes="(min-width: 800px) 410px, 320px" priority={i < 2} draggable={false} className={s.art} />
                  : <b className={s.noart}>{c.name}</b>}
                <span className={s.text}><b>{c.line}</b>{c.meta}</span>
              </span>
            </a>
          );
        })}
      </div>

      <div className={s.go}>
        <button type="button" className={s.arrow} aria-label="Previous program" onClick={() => turnTo(Math.round(goal.current) - 1)}><ChevronLeft aria-hidden /></button>
        <button type="button" className={s.cta} onClick={ask}>Send me {active.name}</button>
        <button type="button" className={s.arrow} aria-label="Next program" onClick={() => turnTo(Math.round(goal.current) + 1)}><ChevronRight aria-hidden /></button>
      </div>
      <p className={s.note}>Free for {days} days. No account, no card.</p>

      <dialog ref={dialog} className={s.dialog} aria-labelledby="pick-title" onClick={(e) => { if (e.target === e.currentTarget) dialog.current?.close(); }}>
        <div className={s.sheet}>
          <h2 id="pick-title" className={s.title}>
            {finished
              ? <><span>{state === 'done' ? 'Day one' : 'You already have'}</span> <span className={s.gold}>{state === 'done' ? 'is on its way' : 'a free plan running'}</span></>
              : <><span>{active.name}</span> <span className={s.gold}>Free for {days} days</span></>}
          </h2>
          <div role="status">
            {state === 'done' && <p>Check your inbox. If it is not there in a minute, look in spam and move it out so the rest arrive too.</p>}
            {state === 'already' && <p>This email is still getting its days. When they finish, come back and pick another program.</p>}
          </div>
          {!finished && (
            <form onSubmit={submit} noValidate>
              <p>Day one comes straight away.</p>
              <input type="email" inputMode="email" autoComplete="email" required aria-label="Your email" placeholder="Your email" value={email} onChange={(e) => { setEmail(e.target.value); setError(null); }} />
              {error && <p role="alert" className={s.error}>{error}</p>}
              <button type="submit" className={s.cta} disabled={state === 'sending'}>{state === 'sending' ? 'Sending' : 'Send me day one'}</button>
              <label className={s.tips}>
                <input type="checkbox" checked={tips} onChange={(e) => setTips(e.target.checked)} />
                <span>Also send me training tips and offers. Optional.</span>
              </label>
              <p className={s.small}>{days} emails, one a day. Unsubscribe in any of them.</p>
            </form>
          )}
          <button type="button" className={s.close} onClick={() => dialog.current?.close()}>Close</button>
        </div>
      </dialog>
    </main>
  );
}

/** Slow sparks behind the ring. Not drawn for people who ask for less motion. */
function Embers() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current, x = cv?.getContext('2d');
    if (!cv || !x || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const size = () => { cv.width = cv.offsetWidth; cv.height = cv.offsetHeight; };
    size();
    const sparks = Array.from({ length: window.innerWidth < 800 ? 26 : 60 }, () => ({ x: Math.random(), y: Math.random(), r: 0.7 + Math.random() * 1.8, v: 0.024 + Math.random() * 0.066, p: Math.random() * 9 }));
    let last = 0;
    const tick = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      x.clearRect(0, 0, cv.width, cv.height);
      x.fillStyle = '#ffb45a';
      for (const e of sparks) {
        e.y -= e.v * dt;
        if (e.y < -0.02) { e.y = 1.02; e.x = Math.random(); }
        x.globalAlpha = Math.max(0, 0.75 * Math.min(1, e.y * 2) * (0.6 + 0.4 * Math.sin(t / 300 + e.p)));
        x.beginPath(); x.arc((e.x + Math.sin(t / 2600 + e.p) * 0.012) * cv.width, e.y * cv.height, e.r, 0, 7); x.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    window.addEventListener('resize', size);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', size); };
  }, []);
  return <canvas ref={ref} aria-hidden className={s.embers} />;
}
