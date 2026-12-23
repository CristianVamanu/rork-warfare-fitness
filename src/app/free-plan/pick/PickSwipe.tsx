'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { pickFilters, type PickCard, type PickTag } from '@/lib/freePlanPick';
import { Embers, ProgramRing, lightOf, useRing } from '@/components/public/ProgramRing';
import s from '@/components/public/swipe.module.css';

/**
 * The swipe chooser: one screen, one ring of cards, one button that always
 * names the card in front. Tapping it asks for the email in a dialog, so the
 * visitor never leaves the page they arrived on.
 * The ring itself is shared with /programs (ProgramRing).
 */

export function PickSwipe({ cards, days, appName, logoUrl }: { cards: PickCard[]; days: number; appName: string; logoUrl: string }) {
  const filters = useMemo(() => pickFilters(cards), [cards]);
  const [filter, setFilter] = useState<string>('all');
  const list = useMemo(() => (filter === 'all' ? cards : cards.filter((c) => c.tags.includes(filter as PickTag))), [cards, filter]);
  const n = list.length;
  const ring = useRing(n, filter);
  const active = list[ring.front] ?? list[0];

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

      <ProgramRing key={filter} ring={ring} cards={list} captions onOpen={ask} />

      <div className={s.go}>
        <button type="button" className={s.arrow} aria-label="Previous program" onClick={() => ring.turn(-1)}><ChevronLeft aria-hidden /></button>
        <button type="button" className={s.cta} onClick={ask}>Send me {active.name}</button>
        <button type="button" className={s.arrow} aria-label="Next program" onClick={() => ring.turn(1)}><ChevronRight aria-hidden /></button>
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
