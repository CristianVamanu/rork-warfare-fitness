'use client';
/**
 * "Make it yours": between choosing a program and the offer. The program is
 * ready as it is; anyone who wants to can go through week 1 on cards and swap
 * what they do not like. Swaps are held here (and in the quiz draft) until the
 * account exists, then saved on it. See lib/programSwaps for what a swap is.
 */
import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useTransform, type PanInfo } from 'framer-motion';
import { ArrowLeftRight, Check, ChevronLeft, ChevronRight, Dumbbell, Loader2, Lock, Undo2, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ExerciseDemo, savedDemoSex, stillFor } from '@/components/workout/ExerciseDemo';
import { fetchAhead } from '@/lib/demo3d/ahead';
import { findDemo, isDemoUrl } from '@/lib/demo3d/find';
import { areaLabel, flaggedAreas } from '@/lib/sessionFit';
import type { AreaId } from '@/lib/aiProgram';
import type { SwapMap, VideoSwap, WeekDay, WeekItem } from '@/lib/programSwaps';
import { exerciseKey } from '@/lib/exerciseName';

type View = 'ready' | 'cards' | 'plan';
interface Card { item: WeekItem; day: number; options: VideoSwap[]; flagged: AreaId[] }

const line = (sets: number, reps: number | string) => {
  const r = String(reps);
  return `${sets} ${sets === 1 ? 'set' : 'sets'} of ${r}`;
};
const lockedLine = (i: WeekItem) => `${i.sets > 1 ? `${i.sets} × ` : ''}${i.reps}`;

/** The exercises worth a card: each lift once, only where there is a good swap that is safe for this person. */
export function buildCards(days: WeekDay[], avoid: AreaId[]): Card[] {
  const seen = new Set<string>();
  const out: Card[] = [];
  days.forEach((d, day) => d.items.forEach((item) => {
    if (item.locked || seen.has(item.key)) return;
    const options = item.options.filter((o) => flaggedAreas({ name: o.name }, avoid).length === 0);
    if (!options.length) return;
    seen.add(item.key);
    out.push({ item, day, options, flagged: flaggedAreas({ name: item.name, muscleGroup: item.muscle }, avoid) });
  }));
  return out;
}

/** The saved swaps that still apply: an answer changed since (kit, an area to protect) can take one off the list. */
export function liveSwaps(days: WeekDay[] | undefined, avoid: AreaId[], swaps: SwapMap | undefined): SwapMap {
  if (!days || !swaps) return {};
  const ok = new Map(buildCards(days, avoid).map((c) => [c.item.key, c.options]));
  return Object.fromEntries(Object.entries(swaps).filter(([k, s]) => ok.get(k)?.some((o) => o.name === s.name)));
}

export function MakeItYours({ programName, weeks, ongoing, daysPerWeek, days, avoid, swaps, onSwaps, backdrop, vv, onBack, onDone }: {
  programName: string; weeks: number; ongoing?: boolean; daysPerWeek: number;
  /** null while loading. */
  days: WeekDay[] | null;
  avoid: AreaId[];
  swaps: SwapMap; onSwaps: (s: SwapMap) => void;
  backdrop: React.ReactNode;
  vv: { h: number; top: number } | null;
  onBack: () => void; onDone: () => void;
}) {
  const [view, setView] = useState<View>(() => (Object.keys(swaps).length ? 'plan' : 'ready'));
  const [at, setAt] = useState(0);
  const [history, setHistory] = useState<{ at: number; swaps: SwapMap }[]>([]);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const cards = useMemo(() => (days ? buildCards(days, avoid) : []), [days, avoid]);
  const byKey = useMemo(() => new Map(cards.map((c) => [c.item.key, c])), [cards]);

  /** What is on the day for this exercise now: the program's lift or the swap. */
  const now = (c: Card) => {
    const s = swaps[c.item.key];
    const o = s && c.options.find((x) => x.name === s.name);
    return o ? { name: o.name, videoUrl: o.videoUrl, sets: o.sets, reps: o.reps, swapped: true } : { name: c.item.name, videoUrl: c.item.videoUrl, sets: c.item.sets, reps: c.item.reps, swapped: false };
  };
  /** Options left for a card: never a lift another swap already put on one of its days. */
  const free = (c: Card) => {
    const taken = new Set<string>();
    for (const d of days ?? []) if (d.items.some((i) => i.key === c.item.key)) for (const i of d.items) if (i.key !== c.item.key && swaps[i.key]) taken.add(exerciseKey(swaps[i.key].name));
    return c.options.filter((o) => !taken.has(exerciseKey(o.name)));
  };
  const setSwap = (c: Card, o: VideoSwap | null) => {
    const next = { ...swaps };
    if (o) next[c.item.key] = { from: c.item.name, name: o.name, videoUrl: o.videoUrl }; else delete next[c.item.key];
    onSwaps(next);
  };
  const keep = () => {
    setHistory((h) => [...h, { at, swaps }]);
    if (at + 1 >= cards.length) setView('plan'); else setAt(at + 1);
  };
  const swap = () => {
    const c = cards[at];
    setHistory((h) => [...h, { at, swaps }]);
    const list = free(c);
    const i = list.findIndex((o) => o.name === swaps[c.item.key]?.name);
    setSwap(c, list[i + 1] ?? null);
  };
  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    setHistory((h) => h.slice(0, -1)); setAt(last.at); onSwaps(last.swaps);
  };
  const back = () => {
    if (view === 'ready') return onBack();
    setView('ready');
  };
  const startCards = () => { setAt(0); setHistory([]); setView('cards'); };
  const count = cards.filter((c) => now(c).swapped).length;

  useEffect(() => {
    if (view !== 'cards') return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'ArrowRight') keep(); if (e.key === 'ArrowLeft') swap(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const card = cards[at];
  // The next few cards, and what this one would be swapped for, are fetched before they are asked for.
  useEffect(() => {
    if (view === 'plan' || !card) return;
    void fetchAhead([card.item, ...free(card).slice(0, 1), ...cards.slice(at + 1, at + 5).map((c) => c.item)], savedDemoSex() ?? 'male'); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, at, cards]);
  return (
    <div data-onb-focus data-testid="make-it-yours" className="onb-shell fixed inset-x-0 top-0 isolate h-[100dvh] flex flex-col overflow-hidden"
      style={vv ? { height: vv.h, transform: vv.top ? `translateY(${vv.top}px)` : undefined } : undefined}>
      {backdrop}
      <div className="flex-shrink-0 px-5 pt-[max(0.75rem,env(safe-area-inset-top))] max-w-lg mx-auto w-full">
        <div className="flex items-center gap-3 h-11">
          <button onClick={back} aria-label="Back" className="-ml-2 w-11 h-11 flex items-center justify-center rounded-full text-white/80"><ChevronLeft className="w-6 h-6" /></button>
          <div className="flex-1 h-[3px] rounded-full bg-accent" aria-hidden />
          <span className="min-w-[2.75rem]" aria-hidden />
        </div>
      </div>

      {!days ? (
        <div className="flex-1 flex items-center justify-center gap-3 text-text-secondary"><Loader2 className="w-5 h-5 text-accent animate-spin" /> <span className="text-[15px]">Loading your first week…</span></div>
      ) : view === 'ready' ? (
        <>
          <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-5 pt-2 pb-3 max-w-lg mx-auto w-full">
            <h1 className="onb-h1">{programName} is <span className="text-accent">ready</span></h1>
            <p className="onb-sub !mb-4">Start it as it is, or go through week 1 and swap anything you don&apos;t like.</p>
            <div className="onb-card overflow-hidden">
              <div className="grid grid-cols-3 divide-x divide-white/[0.06]">
                {[...cards].sort((a, b) => Number(!!b.item.videoUrl) - Number(!!a.item.videoUrl)).slice(0, 3).map((c) => (
                  <div key={c.item.key} className="text-center px-1.5 pt-2.5 pb-2.5 min-w-0">
                    <Clip name={c.item.name} src={c.item.videoUrl} still className="h-24" />
                    <p className="text-[12.5px] font-semibold text-white leading-tight mt-1.5 line-clamp-2">{c.item.name}</p>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 text-center py-3 border-t border-white/[0.06]">
                {[[ongoing ? 'No end date' : `${weeks} weeks`, ongoing ? 'repeats' : 'start to finish'], [`${daysPerWeek} days`, 'every week']].map(([a, b]) => (
                  <div key={b}><p className="text-[18px] font-extrabold text-white">{a}</p><p className="text-[13px] text-text-secondary">{b}</p></div>
                ))}
              </div>
            </div>
          </div>
          <Foot>
            <Button fullWidth size="lg" onClick={() => { onSwaps({}); onDone(); }}>Start as it is <ChevronRight className="w-4 h-4" /></Button>
            <button type="button" onClick={startCards} className="onb-card w-full mt-2.5 h-[52px] text-[16px] font-bold text-white" style={{ borderColor: 'rgb(var(--accent-rgb))' }}>Make it yours</button>
          </Foot>
        </>
      ) : view === 'cards' && card ? (
        <div className="flex-1 min-h-0 flex flex-col px-5 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] onb-cta max-w-lg mx-auto w-full">
          <div className="flex items-end justify-between gap-2">
            <h1 className="onb-h1">Keep or <span className="text-accent">swap?</span></h1>
            <p className="text-[13px] text-text-secondary pb-1 tabular-nums" aria-live="polite">{at + 1} of {cards.length}</p>
          </div>
          <div className="h-[5px] rounded-full bg-white/10 overflow-hidden my-3" aria-hidden><div className="h-full bg-accent rounded-full transition-[width] duration-300" style={{ width: `${(at / cards.length) * 100}%` }} /></div>
          <div className="relative flex-1 min-h-0">
            {cards[at + 1] && <div aria-hidden className="onb-card absolute inset-0 !rounded-[26px] scale-[0.95] translate-y-3.5" />}
            <AnimatePresence initial={false}>
              <SwipeCard key={`${card.item.key}:${now(card).name}`} what={now(card)} from={card.item.name} card={card} onKeep={keep} onSwap={swap} />
            </AnimatePresence>
            {/* The next clip is fetched ahead, so its card is never blank. */}
            {[free(card)[0]?.videoUrl, cards[at + 1]?.item.videoUrl].filter((u): u is string => !!u && !isDemoUrl(u)).map((u) => <video key={u} src={u} preload="auto" muted playsInline aria-hidden tabIndex={-1} className="absolute w-px h-px opacity-0 pointer-events-none" />)}
          </div>
          <div className="flex items-center justify-between min-h-[48px] pt-3">
            <span className="text-[13px] text-text-secondary">Not sure? Keep it.</span>
            <div className="flex items-center gap-1">
              <button type="button" onClick={undo} disabled={!history.length} className="h-11 px-3 flex items-center gap-1.5 text-[14px] font-semibold text-text-secondary disabled:opacity-40"><Undo2 className="w-4 h-4" /> Undo</button>
              <button type="button" onClick={() => setView('plan')} className="h-11 pl-3 text-[15px] font-bold text-white">Keep the rest</button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-5 pt-2 pb-3 max-w-lg mx-auto w-full" data-testid="your-week">
            <h1 className="onb-h1">{count ? 'Your' : 'Week 1 of'} <span className="text-accent">{programName}</span></h1>
            <p className="onb-sub !mb-4">{count ? `${count} exercise${count > 1 ? 's' : ''} swapped, every time ${count > 1 ? 'they come' : 'it comes'} up. The rest of the program stays the same.` : 'As written. You can still swap anything here or during a workout.'}</p>
            {days.map((d, i) => (
              <section key={i} className="mb-4">
                <h2 className="text-[17px] font-extrabold text-white mb-2">Day {i + 1}<span className="ml-2 text-[13px] font-medium text-text-secondary">{d.label}</span></h2>
                <div className="onb-card divide-y divide-white/[0.06]">
                  {d.items.map((it, j) => {
                    const c = byKey.get(it.key);
                    const n = c ? now(c) : null;
                    const id = `${i}:${j}`;
                    const open = openKey === id;
                    return (
                      <div key={id}>
                        <div className="flex items-center gap-3 pl-4 pr-2 py-2 min-h-[56px]">
                          <div className="flex-1 min-w-0">
                            <p className="text-[15px] font-bold text-white leading-tight">{n?.name ?? it.name}</p>
                            <p className="text-[13px] text-text-secondary mt-0.5">{it.locked ? lockedLine(it) : line(n?.sets ?? it.sets, n?.reps ?? it.reps)}</p>
                            {n?.swapped && <p className="text-[13px] font-semibold text-accent">Instead of {it.name}</p>}
                          </div>
                          {c ? (
                            <button type="button" aria-label={`Swap ${n!.name}`} aria-expanded={open} onClick={() => setOpenKey(open ? null : id)} className="w-11 h-11 rounded-full flex items-center justify-center text-accent bg-accent/10"><ArrowLeftRight className="w-[18px] h-[18px]" /></button>
                          ) : (
                            <span className="w-11 h-11 flex items-center justify-center text-text-tertiary" title="Part of the program"><Lock className="w-4 h-4" aria-label="Part of the program" /></span>
                          )}
                        </div>
                        {c && open && (
                          <div className="px-3 pb-3 space-y-1.5">
                            {[null, ...free(c)].map((o) => {
                              const on = o ? n!.name === o.name : !n!.swapped;
                              return (
                                <button key={o?.name ?? 'original'} type="button" aria-pressed={on} onClick={() => { setSwap(c, o); setOpenKey(null); }} className={`onb-card w-full flex items-center gap-3 px-3.5 py-2 min-h-[48px] text-left ${on ? 'is-on' : ''}`}>
                                  <span className="flex-1 min-w-0"><span className="block text-[14px] font-bold text-white leading-tight">{o?.name ?? it.name}</span><span className="block text-[12.5px] text-text-secondary">{line(o?.sets ?? it.sets, o?.reps ?? it.reps)}{o ? '' : ', original'}</span></span>
                                  {on && <Check className="w-4 h-4 text-accent" strokeWidth={3} />}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
          <Foot><Button fullWidth size="lg" onClick={onDone}>Continue <ChevronRight className="w-4 h-4" /></Button></Foot>
        </>
      )}
    </div>
  );
}

function Foot({ children }: { children: React.ReactNode }) {
  return <div className="onb-cta flex-shrink-0 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] max-w-lg mx-auto w-full">{children}</div>;
}

/** A demo clip on white, whole figure in view. The library's clips have white grounds. */
function Clip({ name, src, words, still, className = '' }: { name: string; src?: string; words?: boolean; still?: boolean; className?: string }) {
  const solid = !!findDemo(name, src);
  const [failed, setFailed] = useState(false);
  const show = solid || (!!src && !failed);
  return (
    <div className={`relative w-full rounded-xl overflow-hidden ${solid ? 'd3-ground' : 'bg-white'} ${className}`}>
      {/* Behind the clip too, so a slow or missing one is never an empty card. The 3D one says it is loading by itself. */}
      {!solid && <span className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 text-accent">
        {show ? <Loader2 className="w-5 h-5 animate-spin opacity-60" /> : <Dumbbell className="w-8 h-8" />}
        {words && !show && <span className="text-[13px] text-text-secondary">No demo clip for this one yet</span>}
      </span>}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {show && (solid && still ? <img src={stillFor(name, src)} alt="" className="d3-still absolute inset-0 w-full h-full object-contain" />
        : <ExerciseDemo name={name} videoUrl={src} quiet onFail={() => setFailed(true)} className="absolute inset-0 w-full h-full object-contain pointer-events-none" />)}
    </div>
  );
}

function SwipeCard({ what, from, card, onKeep, onSwap }: {
  what: { name: string; videoUrl?: string; sets: number; reps: number | string; swapped: boolean };
  from: string; card: Card; onKeep: () => void; onSwap: () => void;
}) {
  const calm = useReducedMotion();
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-300, 300], [-14, 14]);
  const keepO = useTransform(x, [20, 90], [0, 1]);
  const swapO = useTransform(x, [-90, -20], [1, 0]);
  const [gone, setGone] = useState(0);
  const leave = (dir: 1 | -1) => { if (gone) return; setGone(dir); if (dir > 0) onKeep(); else onSwap(); };
  const end = (_: unknown, i: PanInfo) => {
    if (Math.abs(i.offset.x) > 85 || (Math.abs(i.offset.x) > 30 && Math.abs(i.velocity.x) > 500)) leave(i.offset.x > 0 ? 1 : -1);
  };
  return (
    <motion.article data-testid="swap-card" style={{ x, rotate, touchAction: 'pan-y' }} drag={gone ? false : 'x'} dragSnapToOrigin dragElastic={1} dragConstraints={{ left: 0, right: 0 }} onDragEnd={end}
      initial={calm ? false : { scale: 0.95, y: 14 }} animate={{ scale: 1, y: 0 }} custom={gone}
      exit={calm ? { opacity: 0, transition: { duration: 0 } } : { x: (gone || (x.get() < 0 ? -1 : 1)) * 520, opacity: 0, transition: { duration: 0.26, ease: 'easeIn' } }}
      className={`onb-card absolute inset-0 !rounded-[26px] overflow-hidden flex flex-col select-none ${gone ? 'z-20 pointer-events-none' : 'z-10 cursor-grab active:cursor-grabbing'}`}>
      <motion.span aria-hidden style={{ opacity: keepO }} className="absolute z-10 left-4 top-5 -rotate-6 rounded-xl px-4 py-1 text-[28px] font-extrabold bg-[#1D8A4A] !text-white onb-stamp">Keep</motion.span>
      <motion.span aria-hidden style={{ opacity: swapO }} className="absolute z-10 right-4 top-5 rotate-6 rounded-xl px-4 py-1 text-[28px] font-extrabold bg-[#D63A26] !text-white onb-stamp">Swap</motion.span>
      <div className="flex-1 min-h-0 p-3 pb-0"><Clip key={what.videoUrl} name={what.name} src={what.videoUrl} words className="h-full" /></div>
      <div className="px-5 pt-2.5 pb-4">
        {what.swapped && <p className="text-[13px] font-semibold text-accent">Instead of {from}</p>}
        <h2 className="text-[23px] leading-tight font-extrabold text-white" style={{ textWrap: 'balance' }}>{what.name}</h2>
        <p className="text-[15px] text-text-secondary mt-1"><span className="font-bold text-white">{line(what.sets, what.reps)}</span>{card.item.muscle ? <span className="ml-3 capitalize">{card.item.muscle}</span> : null}</p>
        {!what.swapped && card.flagged.length > 0 && <p className="onb-warn-text text-[13px] font-semibold mt-1">Loads your {card.flagged.map((a) => areaLabel(a).toLowerCase()).join(' and ')}. A swap avoids that.</p>}
        <div className="flex justify-center gap-6 mt-3" onPointerDownCapture={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => leave(-1)} aria-label="Swap this exercise" className="onb-card !rounded-full w-[60px] h-[60px] flex items-center justify-center text-[#D63A26] active:scale-90 transition-transform"><X className="w-7 h-7" strokeWidth={3} /></button>
          <button type="button" onClick={() => leave(1)} aria-label="Keep this exercise" className="rounded-full w-[60px] h-[60px] flex items-center justify-center bg-accent text-black active:scale-90 transition-transform"><Check className="w-7 h-7" strokeWidth={3} /></button>
        </div>
      </div>
    </motion.article>
  );
}
