'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from '@/contexts/ThemeContext';
import { THEMES } from '@/lib/themes';
import { welcomeState, onWelcomeState } from '@/lib/welcomeGate';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { tourAlreadySeen } from '@/lib/appTourSeen';

/**
 * Guided tour of the home screen. Runs once per ACCOUNT the first time a
 * member lands on the dashboard (lib/appTourSeen), and again whenever they pick "Take the tour"
 * in Profile (startAppTour). Each step spotlights one real element on the
 * page, found by its data-tour attribute, and explains it in a sentence. A
 * step whose element is not on screen (desktop layout, hidden card) is skipped.
 *
 * The card stays docked at the bottom (above the tab bar) for the whole tour
 * and only the spotlight moves. The page scrolls just far enough to bring a
 * target into the space above the card, never to centre it, so the screen
 * moves steadily down the page instead of jumping down and back up. The
 * steps run top to bottom for the same reason: theme button, then the cards
 * in page order, then the tab bar.
 */
const DONE_KEY = 'wf:tour-done:v1';
const START_KEY = 'wf:tour-start';
const START_EVENT = 'wf:tour-start';

interface Step { target?: string; title: string; body: string; themes?: boolean }
const STEPS: Step[] = [
  { title: 'Welcome to Warfare Fitness', body: 'A 30-second look at where everything lives. You can skip at any time and retake it from Profile.' },
  { target: '[data-tour="theme"]', title: 'Make it yours', body: 'Eight colour themes, dark and light. Tap one to try it now. You can change it any time from this button.', themes: true },
  { target: '[data-tour="week"]', title: 'Your week', body: 'Your streak and how many sessions you have done this week. Start Workout opens today’s session.' },
  { target: '[data-tour="today"]', title: 'Today’s numbers', body: 'Calories, sessions this week, total workouts and protein, updated as you log.' },
  { target: '[data-tour="tiles"]', title: 'Fuel and recovery', body: 'Jump straight to Nutrition, Hydration and Recovery.' },
  { target: '[data-tour="quick"]', title: 'Quick log', body: 'The challenge on the left: today’s, or your own once you have joined one. Add protein and water on the right without leaving home.' },
  { target: '[data-tour="nav-training"]', title: 'Training', body: 'Your program, the exercise library and every way to start a workout.' },
  { target: '[data-tour="nav-progress"]', title: 'Progress', body: 'Your stats, personal records and body measurements over time.' },
  { target: '[data-tour="nav-community"]', title: 'Community', body: 'Channels, challenges and the PR wall with other members.' },
  { target: '[data-tour="nav-profile"]', title: 'Profile', body: 'Your level, achievements, quests and support. The tour lives here too.' },
  { title: 'You’re set', body: 'Start today’s workout whenever you’re ready.' },
];

/** Profile's "Take the tour": go home and start from the first step. */
export function startAppTour(router: { push: (href: string) => void }, pathname: string) {
  try { sessionStorage.setItem(START_KEY, '1'); } catch { /* private mode */ }
  if (pathname === '/dashboard') window.dispatchEvent(new Event(START_EVENT));
  else router.push('/dashboard');
}

/** A payment made in the last two minutes (the marker checkout and the store purchase leave). */
const justPaid = (): boolean => {
  try { const at = Number(sessionStorage.getItem('wf:justPaidAt')); return at > 0 && Date.now() - at < 120_000; } catch { return false; }
};

const visibleEl = (sel?: string): HTMLElement | null => {
  if (!sel) return null;
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
    const r = el.getBoundingClientRect();
    if (r.width > 4 && r.height > 4) return el;
  }
  return null;
};

export function AppTour({ ready }: { ready: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const [index, setIndex] = useState<number | null>(null);
  const [rect, setRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = useState(190);
  // Distance from the bottom of the screen to the card: clear of the tab bar when there is one.
  const [dock, setDock] = useState(20);
  const { theme, setTheme } = useTheme();

  const { user, profile } = useAuth();
  // Read through refs inside the start loop, which outlives a render.
  const seenRef = useRef(true);
  const deviceDone = () => { try { return localStorage.getItem(DONE_KEY) === '1'; } catch { return true; } };
  const seen = tourAlreadySeen({ accountSeen: !!profile?.appTourSeenAt, deviceDone: deviceDone(), createdAt: profile?.createdAt });
  seenRef.current = seen;

  const uid = user?.uid;
  const finish = useCallback(() => {
    setIndex(null);
    try { localStorage.setItem(DONE_KEY, '1'); } catch { /* private mode */ }
    // On the account, so it is once per person: not replayed on their other
    // devices, and not skipped for a new account on a device someone else
    // has already taken the tour on.
    if (uid) void updateDoc(doc(db, 'users', uid), { appTourSeenAt: serverTimestamp() }).catch(() => {});
  }, [uid]);

  // Start: first visit on this device, or an explicit request from Profile.
  useEffect(() => {
    if (!ready || pathname !== '/dashboard' || index !== null) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const requested = () => { try { return sessionStorage.getItem(START_KEY) === '1'; } catch { return false; } };
    const done = () => seenRef.current;
    const tryStart = () => {
      if (cancelled) return;
      if (!requested() && done()) return;
      // The welcome video goes first: the tour waits until it has been
      // closed, or until it is known that there is none to show.
      // 'waiting' (a video exists but this account has no access yet) only
      // holds the tour just after a payment, while the membership is on its
      // way; someone browsing without a membership is not kept waiting.
      const w = welcomeState();
      if (w === 'checking' || w === 'open' || (w === 'waiting' && justPaid())) { timer = setTimeout(tryStart, 600); return; }
      // Never open over another dialog (rating prompt, paywall), and wait
      // until the home cards have actually rendered.
      if (document.querySelector('[role="dialog"]') || !visibleEl('[data-tour="week"]')) { timer = setTimeout(tryStart, 1200); return; }
      try { sessionStorage.removeItem(START_KEY); } catch { /* ignore */ }
      window.scrollTo({ top: 0 });
      setIndex(0);
    };
    timer = setTimeout(tryStart, 900);
    const onEvent = () => { clearTimeout(timer); timer = setTimeout(tryStart, 50); };
    window.addEventListener(START_EVENT, onEvent);
    return () => { cancelled = true; clearTimeout(timer); window.removeEventListener(START_EVENT, onEvent); };
  // `seen` too: the answer can change once the profile's details arrive.
  }, [ready, pathname, index, seen]);

  // The welcome video opened while the tour was already running: step aside
  // without marking the tour done, so it starts again after Let's Go.
  useEffect(() => {
    if (index === null) return;
    const check = () => { if (welcomeState() === 'open') setIndex(null); };
    check();
    return onWelcomeState(check);
  }, [index]);

  // Leaving the dashboard mid-tour ends it quietly (it can be retaken).
  useEffect(() => { if (index !== null && pathname !== '/dashboard') finish(); }, [pathname, index, finish]);

  const go = useCallback((from: number, dir: 1 | -1) => {
    let i = from + dir;
    while (i >= 0 && i < STEPS.length && STEPS[i].target && !visibleEl(STEPS[i].target)) i += dir;
    if (i >= STEPS.length) finish(); else if (i >= 0) setIndex(i);
  }, [finish]);

  // Measure the current target and follow it while the page moves.
  useLayoutEffect(() => {
    if (index === null) return;
    // The tab bar, when it is on screen: the highest of its visible buttons marks its top edge.
    const tabs = Array.from(document.querySelectorAll<HTMLElement>('[data-tour^="nav-"]')).map((n) => n.getBoundingClientRect())
      .filter((r) => r.width > 4 && r.height > 4 && r.top > window.innerHeight / 2);
    const bottomGap = tabs.length ? Math.round(window.innerHeight - Math.min(...tabs.map((r) => r.top))) + 18 : 20;
    setDock(bottomGap);
    const el = visibleEl(STEPS[index].target);
    if (!el) { setRect(null); return; }
    let last = '';
    const measure = () => {
      const r = el.getBoundingClientRect();
      const key = `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}`;
      if (key === last) return;
      last = key;
      setRect({ x: r.left, y: r.top, w: r.width, h: r.height });
    };
    // Scroll only as far as needed to fit the target between the top of the
    // screen and the docked card. Things pinned to the screen never scroll.
    if (getComputedStyle(el).position !== 'fixed' && !el.closest('nav') && !el.matches('[data-tour^="nav-"]')) {
      const r = el.getBoundingClientRect();
      const top = 14, bottom = window.innerHeight - bottomGap - (cardRef.current?.offsetHeight ?? cardH) - 22;
      let delta = 0;
      if (r.height > bottom - top || r.top < top) delta = r.top - top;
      else if (r.bottom > bottom) delta = r.bottom - bottom;
      if (Math.abs(delta) > 4) {
        const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.scrollBy({ top: delta, behavior: calm ? 'auto' : 'smooth' });
      }
    }
    measure();
    // Follow the element frame by frame while the smooth scroll runs, so the
    // spotlight stays on it instead of catching up afterwards.
    let raf = 0; const until = performance.now() + 900;
    const loop = () => { measure(); if (performance.now() < until) raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    window.addEventListener('resize', measure); window.addEventListener('scroll', measure, { passive: true });
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  useLayoutEffect(() => { if (cardRef.current) setCardH(cardRef.current.offsetHeight); }, [index, rect]);

  useEffect(() => {
    if (index === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish();
      else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); go(index, 1); }
      else if (e.key === 'ArrowLeft') go(index, -1);
    };
    window.addEventListener('keydown', onKey);
    cardRef.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [index, go, finish]);

  if (index === null) return null;
  const step = STEPS[index];
  const last = index === STEPS.length - 1;
  const PAD = 6;

  return (
    <div className="wf-tour" role="dialog" aria-modal="true" aria-label="App tour">
      {rect
        ? <div className="wf-tour-spot" style={{ left: rect.x - PAD, top: rect.y - PAD, width: rect.w + PAD * 2, height: rect.h + PAD * 2 }} />
        : <div className="wf-tour-dim" />}
      <div
        ref={cardRef}
        tabIndex={-1}
        className="wf-tour-card"
        style={step.target ? { bottom: dock } : { top: '50%', transform: 'translateY(-50%)' }}
      >
        <p className="wf-tour-count">{index + 1} / {STEPS.length}</p>
        <h2>{step.title}</h2>
        <p className="wf-tour-body">{step.body}</p>
        {step.themes && (
          <div className="wf-tour-themes" role="group" aria-label="Themes">
            {THEMES.map((t) => (
              <button key={t.id} type="button" className="wf-tour-sw" aria-label={t.name} aria-pressed={theme === t.id} title={t.name}
                onClick={() => setTheme(t.id)} style={{ background: `linear-gradient(135deg, ${t.swatch[0]} 0 50%, ${t.swatch[2]} 50% 100%)` }} />
            ))}
          </div>
        )}
        <div className="wf-tour-bar" aria-hidden><i style={{ width: `${((index + 1) / STEPS.length) * 100}%` }} /></div>
        <div className="wf-tour-actions">
          {!last && <button type="button" className="wf-tour-skip" onClick={finish}>Skip</button>}
          <span style={{ flex: 1 }} />
          {index > 0 && <button type="button" className="wf-tour-back" onClick={() => go(index, -1)}>Back</button>}
          <button type="button" className="wf-tour-next" onClick={() => { if (last) { finish(); router.push('/training'); } else go(index, 1); }}>
            {last ? 'Go to Training' : index === 0 ? 'Show me' : 'Next'}
          </button>
        </div>
        {last && <button type="button" className="wf-tour-skip wf-tour-close" onClick={finish}>Stay on Home</button>}
      </div>
    </div>
  );
}
