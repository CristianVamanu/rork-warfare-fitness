'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { goalCards, pickFilters, type PickCard } from '@/lib/freePlanPick';
import { EmberBed, FlyingSparks } from '@/components/public/Fire';
import { ProgramRing, lightOf, useRing } from '@/components/public/ProgramRing';
import s from '@/components/public/swipe.module.css';

export interface LibraryCard extends PickCard {
  description: string;
  goal?: string;
  /** Value and unit: ["12", "weeks"]. */
  facts: [string, string][];
}

/** The program library: swipe the posters, read the front one, open it. */
export function ProgramLibrary({ cards, nav }: { cards: LibraryCard[]; nav: React.ReactNode }) {
  const router = useRouter();
  // /programs?for=strength, from the goal cards on the homepage. Read after load, so the page stays static.
  const [asked, setAsked] = useState<string | null>(null);
  const filters = useMemo(() => pickFilters(cards, asked), [cards, asked]);
  const [filter, setFilter] = useState<string>('all');
  const list = useMemo(() => goalCards(cards, filter), [cards, filter]);
  useEffect(() => {
    const want = new URLSearchParams(window.location.search).get('for');
    if (want && pickFilters(cards, want).some((f) => f.key === want)) { setAsked(want); setFilter(want); }
  }, [cards]);
  const ring = useRing(list.length, filter);
  const active = list[ring.front] ?? list[0];
  const [c1, c2] = lightOf(active);

  return (
    <main className={`${s.page} ${s.lib}`}>
      <div key={c1} aria-hidden className={s.light} style={{ '--c': c1, '--c2': c2 } as React.CSSProperties} />
      <EmberBed />
      <FlyingSparks />
      <div className={s.nav}>{nav}</div>
      <h1 className={s.title}><span>Pick your</span> <span className={s.gold}>fight</span></h1>

      <div className={s.filters} role="group" aria-label="Show programs for">
        {filters.map((f) => (
          <button key={f.key} type="button" aria-pressed={filter === f.key} className={filter === f.key ? s.on : undefined} onClick={() => setFilter(f.key)}>{f.label}</button>
        ))}
      </div>

      <ProgramRing key={filter} ring={ring} cards={list} onOpen={(c) => router.push(c.href)} />

      <h2 className={`${s.title} ${s.name}`} style={{ '--len': active.name.length } as React.CSSProperties}><span>{active.name}</span></h2>
      <p className={s.desc}>{active.description}</p>
      <dl className={s.facts}>
        {active.facts.map(([value, unit]) => <div key={unit}><dt>{unit}</dt><dd>{value}</dd></div>)}
      </dl>
      <div className={s.go}>
        <button type="button" className={s.arrow} aria-label="Previous program" onClick={() => ring.turn(-1)}><ChevronLeft aria-hidden /></button>
        <Link href={active.href} className={s.cta}>See the program</Link>
        <button type="button" className={s.arrow} aria-label="Next program" onClick={() => ring.turn(1)}><ChevronRight aria-hidden /></button>
      </div>
      <Link href="/onboarding" className={s.quiz}>Not sure? Find my program</Link>
    </main>
  );
}
