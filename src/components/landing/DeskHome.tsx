'use client';

/**
 * The homepage on a computer (1200px up), drawn over one piece of artwork
 * (public/landing/desk/plate-1.webp, 3072x2048). Every word and button sits on
 * top of it as real text in an SVG with the artwork's own coordinates, so the
 * page keeps its proportions at any width. Phones and tablets never show it,
 * and the artwork is a CSS background, so they never download it either.
 */
import Link from 'next/link';
import { useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { GooglePlayBadge } from '@/components/ui/GooglePlayBadge';
import { OperatorLine } from '@/components/ui/OperatorLine';
import { pickCard } from '@/lib/freePlanPick';
import { UNIT_STANDARDS } from '@/lib/ptStandards';
import { slugify } from '@/lib/slug';
import { PLAY_TRADEMARK_LINE } from '@/lib/storeLinks';
import s from './deskHome.module.css';

const WIDE = '(min-width: 1200px)';
const watch = (f: () => void) => { const m = window.matchMedia(WIDE); m.addEventListener('change', f); return () => m.removeEventListener('change', f); };

/** Text set to an exact width, so it stays where the artwork expects it. */
function T({ x, y, w, size, c, children }: { x: number; y: number; w: number; size: number; c: string; children: string }) {
  return <text x={x} y={y} fontSize={size} textLength={w} lengthAdjust="spacingAndGlyphs" className={c}>{children}</text>;
}
const Arrow = ({ x, y, dark }: { x: number; y: number; dark?: boolean }) => <path d={`M${x} ${y}h11m-4.5-4.5 4.5 4.5-4.5 4.5`} className={s.ln} stroke={dark ? '#140a00' : '#ff9a1f'} />;

function Pill({ href, x, y, w, h, tx, tw, size = 15.5, children }: { href: string; x: number; y: number; w: number; h: number; tx: number; tw: number; size?: number; children: string }) {
  return (
    <Link href={href} className={s.btn}>
      <rect x={x} y={y} width={w} height={h} rx={h / 2} fill="url(#dhBtn)" />
      <T x={tx} y={y + h / 2 + 5.3} w={tw} size={size} c={`${s.b} ${s.dk}`}>{children}</T>
      <Arrow x={tx + tw + 8} y={y + h / 2} dark />
    </Link>
  );
}

const cls = (...n: string[]) => n.map((k) => s[k]).join(' ');

const FEATURES: [number, string, number, string, number][] = [
  [136, 'AI Coach', 58, 'Smart, adaptive training', 117], [377, 'Track Progress', 97, 'See real results', 76],
  [623, 'Gamification', 83, 'Earn rewards & rank up', 116], [889, 'Community', 75, 'Train together', 70],
  [1102, 'Nutrition', 58, 'Fuel your goals', 78], [1321, 'Recovery', 62, 'Optimise performance', 115],
];
const GOALS: [number, number, number, string, number, string, number, string][] = [
  [352, 632, 382, 'FAT LOSS', 83, 'Get leaner. Faster.', 100, 'fat'], [626, 919, 657, 'MUSCLE', 75, 'Build size & power.', 104, 'muscle'],
  [915, 1200, 945, 'STRENGTH', 96, 'Lift heavier. Stronger.', 119, 'strength'], [1198, 1490, 1228, 'ATHLETIC', 86, 'Move better. Perform more.', 152, 'athletic'],
];
const MENUS: [number, number, string, [string, string][]][] = [
  [420, 55, 'Programs', [['All programs', '/programs'], ['Find my program', '/onboarding'], ['Free week', '/free-plan/pick']]],
  [520, 62, 'Challenges', [['All challenges', '/challenges'], ['Ripz', '/ripz']]],
  [630, 65, 'Community', [['Join us', '/onboarding'], ['Partners', '/partners']]],
  [742, 62, 'Standards', [['Fitness standards', '/standards'], ['Calculators', '/tools']]],
  [841, 29, 'More', [['Pricing', '#pricing'], ['FAQ', '#faq'], ['Download', '/download']]],
];
const PACKS: [string, string][] = [['teal', 'Plank'], ['green', 'Sit-ups'], ['blue', 'Squats'], ['gold', 'Push-ups'], ['red', 'Lunges'], ['purple', 'Mountain climbers'], ['steel', 'Wild card']];

const goalPath = (a: number, b: number) =>
  `M${a + 32} 559H${b - 14}Q${b + 1} 559 ${b - 2} 574L${b - 18} 716Q${b - 20} 731 ${b - 35} 731H${a + 14}Q${a - 1} 731 ${a + 1} 716L${a + 17} 574Q${a + 19} 559 ${a + 32} 559Z`;

type Source = { id: string; name: string; level: string; goal: string; daysPerWeek: number };

export function DeskHome({ ctaLabel, terms, trialDays, programs, onDemo }: {
  ctaLabel: string;
  /** What the trial costs afterwards; always shown under the button. */
  terms: string;
  trialDays: number;
  programs: Source[];
  onDemo: () => void;
}) {
  const wide = useSyncExternalStore(watch, () => window.matchMedia(WIDE).matches, () => false);
  const [find, setFind] = useState(false);
  const [q, setQ] = useState('');
  const list = useMemo(() => programs.map((p) => ({ name: p.name, line: pickCard(p as Parameters<typeof pickCard>[0], '').line, href: `/programs/${slugify(p.name)}` }))
    .sort((a, b) => a.name.localeCompare(b.name)), [programs]);
  const hits = list.filter((p) => `${p.name} ${p.line}`.toLowerCase().includes(q.trim().toLowerCase()));
  const count = String(programs.length || 16);
  // The button in the artwork's spot holds about 18 letters.
  const cta = /^Start \d+-Day Free Trial$/.test(ctaLabel) ? 'Start Free Trial' : ctaLabel;

  return (
    <div className={s.root}>
      <div className={s.top}>
        <svg viewBox="0 0 1536 917" fill="none">
          <defs>
            <linearGradient id="dhW" x1="0" y1="0" x2="0" y2="1"><stop offset=".3" stopColor="#fff" /><stop offset=".85" stopColor="#c3c4cc" /></linearGradient>
            <linearGradient id="dhO" x1="0" y1="0" x2="0" y2="1"><stop offset=".25" stopColor="#ffa000" /><stop offset=".85" stopColor="#ff6d00" /></linearGradient>
            <linearGradient id="dhBtn" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#ffa31a" /><stop offset="1" stopColor="#ff8000" /></linearGradient>
          </defs>
          <g role="img" aria-label="Warfare Fitness">
            <T x={140} y={47} w={109} size={20.5} c={cls('si', 'w')}>WARFARE</T>
            <T x={140} y={66.5} w={95} size={17} c={cls('si2', 'o', 'sp')}>FITNESS</T>
          </g>
          <T x={60} y={137} w={274} size={16} c={cls('si2', 'o')}>{'DISCIPLINE\u00a0 • \u00a0PROGRESS\u00a0 • \u00a0RESULTS'}</T>
          <g role="heading" aria-level={1} aria-label="Could you pass selection?">
            <T x={66} y={200} w={582} size={64.5} c={cls('h1', 'gw')}>COULD YOU PASS</T>
            <T x={59} y={266} w={520} size={76} c={cls('h1', 'go')}>SELECTION?</T>
          </g>
          <text x={59} y={303} fontSize={17} className={cls('m', 'w')}>{`Test yourself against ${UNIT_STANDARDS.length} real military fitness standards.`}</text>
          <text x={59} y={323.5} fontSize={17} className={cls('m', 'w')}>Then get the training plan that gets you there,</text>
          <text x={59} y={344} fontSize={17} className={cls('m', 'w')}>with every set and every gain tracked.</text>
          <Pill href="/standards" x={59} y={368} w={169.5} h={43} tx={80} tw={106}>Take Free Test</Pill>
          <g className={s.ring} role="button" tabIndex={0} aria-label="Watch trailer" onClick={onDemo}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onDemo(); } }}>
            <rect x={255} y={368} width={156} height={43} rx={21.5} />
            <T x={310} y={395} w={80} size={15.5} c={cls('b', 'w')}>Watch Trailer</T>
          </g>
          <Link href="/onboarding"><text x={59} y={432} fontSize={12.6} className={cls('m', 'w')}><tspan className={cls('b', 'o')} textDecoration="underline">{cta}</tspan>{`\u00a0\u00a0\u00a0${terms}`}</text></Link>
          <Pill href="/onboarding" x={1378} y={26} w={125.5} h={38.5} tx={1398} tw={69} size={15}>Get Started</Pill>
          {FEATURES.map(([x, t, tw, d, dw]) => (
            <g key={t}>
              <T x={x} y={485} w={tw} size={15.3} c={cls('b', x > 1300 ? 'dk' : 'w')}>{t}</T>
              <T x={x} y={502} w={dw} size={11.6} c={cls('m', x > 1000 ? 'dk' : 'w')}>{d}</T>
            </g>
          ))}
          <T x={56} y={574} w={152} size={15} c={cls('si2', 'o')}>TRAINING PROGRAMS</T>
          <g role="heading" aria-level={2} aria-label="Programs for every goal.">
            <T x={56} y={612} w={257} size={37} c={cls('h2', 'gw')}>PROGRAMS FOR</T>
            <T x={53} y={646} w={244} size={38.5} c={cls('h2', 'go')}>EVERY GOAL.</T>
          </g>
          <T x={53} y={673} w={251} size={15.6} c={cls('m', 'w')}>From fat loss to elite performance —</T>
          <T x={53} y={692} w={204} size={15.6} c={cls('m', 'w')}>find the program that fits you.</T>
          <Link href="/programs" className={s.ring}>
            <rect x={53.5} y={712.5} width={160} height={37} rx={18.5} />
            <T x={74} y={736} w={104} size={14.2} c={cls('b', 'o')}>Browse Programs</T>
            <Arrow x={184} y={731} />
          </Link>
          {GOALS.map(([a, b, x, t, tw, d, dw, tag]) => (
            <Link key={t} href={`/programs?for=${tag}`} className={s.goal} aria-label={`${t.toLowerCase()} programs. ${d}`}>
              <path d={goalPath(a, b)} />
              <T x={x} y={648} w={tw} size={23.5} c={cls('cd', 'w')}>{t}</T>
              <T x={x - 2} y={667} w={dw} size={13} c={cls('cs', 'w')}>{d}</T>
              <T x={x - 6} y={705} w={46} size={14} c={cls('cs2', 'o')}>Explore</T>
              <Arrow x={x + 46} y={700} />
            </Link>
          ))}
          <T x={140} y={823} w={54} size={15} c={cls('si2', 'o')}>JOIN US</T>
          <g role="heading" aria-level={2}><T x={138} y={855} w={453} size={30.5} c={cls('cd', 'w')}>BECOME PART OF SOMETHING BIGGER.</T></g>
          <T x={138} y={876} w={424} size={14.3} c={cls('m', 'w')}>Compete, connect and grow with a community that shares your mindset.</T>
          <Pill href="/onboarding" x={935} y={819} w={205.5} h={47.5} tx={963} tw={132} size={16}>Join the Community</Pill>
          <path d="M1226 819h28M1229 811v16M1234 808v22M1246 808v22M1251 811v16" stroke="#ff8a0f" strokeWidth={4} strokeLinecap="round" />
          {([[1240, count, 'Programs'], [1347.5, '600+', 'Exercise videos'], [1454, trialDays > 0 ? `${trialDays} days` : '2 min', trialDays > 0 ? 'Free trial' : 'To your program']] as const).map(([x, v, l]) => (
            <g key={l} textAnchor="middle">
              <text x={x} y={856} fontSize={21} className={cls('b', 'w')}>{v}</text>
              <text x={x} y={873} fontSize={12} className={cls('m', 'w')}>{l}</text>
            </g>
          ))}
        </svg>
        <nav aria-label="Main">
          {MENUS.map(([x, w, label, links]) => <Menu key={label} x={x} w={w} label={label} links={links} />)}
          <Link href="/login" className={s.login}>Sign in</Link>
          <button type="button" className={s.find} aria-label="Search programs" onClick={() => { setQ(''); setFind(true); }}><Search aria-hidden /></button>
        </nav>
      </div>

      <section className={s.ripz} aria-labelledby="dh-ripz">
        <div className={s.copy}>
          <p className={s.eye}>Ripz challenge</p>
          <h2 id="dh-ripz"><span>Rip a pack.</span> <b>Do the reps.</b></h2>
          <p>Pick your level, spin the wheel and tear open a pack. It deals your challenge: push-ups, squats, sit-ups, planks and more. Beginners start from 5 reps. Free, no account needed.</p>
          <Link href="/ripz" className={s.cta}>Rip a free pack <svg viewBox="0 0 13 12" fill="none" aria-hidden><path d="M1 6h11M7.5 1.5 12 6l-4.5 4.5" /></svg></Link>
        </div>
        <div className={s.packs}>
          {/* Mounted on a computer only, so phones do not download the packs. */}
          {wide && PACKS.map(([c, n], i) => {
            const d = i - 3;
            return (
              <Link key={c} href="/ripz" aria-label={`${n} pack`} style={{ ['--d' as string]: d, ['--a' as string]: Math.abs(d) }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/ripz/${c}_sm.webp`} alt="" width={380} height={603} loading="lazy" draggable={false} />
              </Link>
            );
          })}
        </div>
      </section>

      <Modal open={find} onClose={() => setFind(false)} title="Search programs">
        <input autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search programs" aria-label="Search programs"
          className="w-full bg-surface border border-white/10 rounded-xl px-4 py-3 text-white text-base placeholder:text-text-tertiary focus:outline-none focus:border-accent/50" />
        <ul className="mt-3">
          {hits.map((p) => (
            <li key={p.href}><Link href={p.href} className="flex justify-between gap-4 rounded-lg px-3 py-2.5 text-white hover:bg-accent/15">{p.name}<span className="text-text-secondary text-right">{p.line}</span></Link></li>
          ))}
          {hits.length === 0 && <li className="px-3 py-2.5 text-text-secondary">{list.length ? 'No program with that name.' : <Link href="/programs" className="underline">See all programs</Link>}</li>}
        </ul>
      </Modal>
    </div>
  );
}

/** Opens on click or hover; closes on Escape, on leaving, or when focus moves out. */
function Menu({ x, w, label, links }: { x: number; w: number; label: string; links: [string, string][] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={s.menu} style={{ left: `calc(${x} * var(--k))` }} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
      onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
      <button type="button" aria-expanded={open} aria-label={label} onClick={() => setOpen(true)}>
        <svg viewBox={`0 0 ${w + 14} 24`} style={{ width: `calc(${w + 14} * var(--k))` }} aria-hidden>
          <T x={0} y={16.5} w={w} size={15} c={cls('b', 'w')}>{label}</T>
          <path d={`M${w + 5} 10l3.5 3.5 3.5-3.5`} className={s.ln} stroke="#fff" />
        </svg>
      </button>
      {open && <div>{links.map(([t, h]) => <Link key={h} href={h} onClick={() => setOpen(false)}>{t}</Link>)}</div>}
    </div>
  );
}

const FOOT: [string, string][] = [['Programs', '/programs'], ['Challenges', '/challenges'], ['Standards', '/standards'], ['Calculators', '/tools'], ['Partners', '/partners'], ['For coaches', '/trainers'], ['Privacy', '/privacy'], ['Terms', '/terms'], ['Sign in', '/login']];
const SOCIAL: [string, string, ReactNode][] = [
  ['YouTube', 'https://www.youtube.com/@warfarefitness', <path key="y" fillRule="evenodd" d="M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm6 3.5v7l6-3.5-6-3.5Z" fill="currentColor" />],
  ['Instagram', 'https://www.instagram.com/warfarefitnessapp', <g key="i" stroke="currentColor" strokeWidth="2" fill="none"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.2" cy="6.8" r=".6" /></g>],
];

export function DeskFooter({ appName, playUrl, iosUrl }: { appName: string; playUrl: string; iosUrl?: string }) {
  return (
    <footer className={s.foot}>
      <div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo-wf.webp" alt={appName} width={920} height={155} loading="lazy" />
        <nav aria-label="Footer">{FOOT.map(([t, h]) => <Link key={t} href={h}>{t}</Link>)}</nav>
        {iosUrl ? <a href={iosUrl} target="_blank" rel="noopener noreferrer" className={s.ios}>App Store</a> : <span className={s.ios}><small>iPhone app</small>Coming soon</span>}
        <GooglePlayBadge href={playUrl} height={44} />
        {SOCIAL.map(([t, h, icon]) => <a key={t} href={h} target="_blank" rel="noopener noreferrer" aria-label={t} className={s.soc}><svg viewBox="0 0 24 24" aria-hidden>{icon}</svg></a>)}
      </div>
      <div className={s.base}>
        <div><p>&copy; {new Date().getFullYear()} {appName}. All rights reserved. {PLAY_TRADEMARK_LINE}</p><OperatorLine className="mt-1" /></div>
        <p className={s.motto}>Train. Progress. Belong.</p>
      </div>
    </footer>
  );
}
