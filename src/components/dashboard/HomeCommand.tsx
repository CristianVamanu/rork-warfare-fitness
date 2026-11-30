'use client';

/**
 * Top of Home: athlete hero with the greeting, the readiness card (watch
 * readiness, or this week's training score when there is no watch data),
 * today's numbers, the Nutrition / Hydration / Recovery cards, today's
 * challenge and the streak. Dark glass with amber glow, same on web and apps.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Sparkles, Play, ChevronRight, Flame, Droplet, Dumbbell, Trophy, Utensils, Flower2, Plus, Minus, Beef, Footprints, CalendarCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { getHeroImage, heroSexFromProfile } from '@/lib/hero';
import { useTheme } from '@/contexts/ThemeContext';
import { themeById } from '@/lib/themes';
import { useHealthHistory } from '@/lib/useHealthHistory';
import { readiness } from '@/lib/healthTrends';
import { useHomeChallenge } from './HomeHero';
import { HomeDesktop } from './HomeDesktop';

const AMBER = 'var(--accent)';
const GLOW_CARD: React.CSSProperties = {
  // Thin edge: faint at the top, amber along the bottom (gradient border),
  // and a small glow just under the card. Mostly dark, like the design.
  // Colours come from --hc-* in globals.css, so light mode gets light cards.
  border: '1px solid transparent',
  background: 'var(--hc-card-bg)',
  boxShadow: 'var(--hc-card-shadow)',
};

function Gauge({ value, size = 124 }: { value: number; size?: number }) {
  // 270° arc, open at the bottom; thick rounded stroke with an amber glow.
  const R = 62, C = 2 * Math.PI * R, ARC = C * 0.75;
  return (
    <svg width={size} height={size} viewBox="0 0 150 150" role="img" aria-label={`${value} out of 100`}>
      <circle cx="75" cy="75" r={R} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="11" strokeLinecap="round"
        strokeDasharray={`${ARC} ${C}`} transform="rotate(135 75 75)" />
      <circle cx="75" cy="75" r={R} fill="none" stroke="url(#gArc)" strokeWidth="11" strokeLinecap="round"
        strokeDasharray={`${(Math.max(0, Math.min(100, value)) / 100) * ARC} ${C}`} transform="rotate(135 75 75)"
        style={{ filter: 'drop-shadow(0 0 6px rgb(var(--accent-rgb) / 0.85))' }} />
      <defs><linearGradient id="gArc" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="var(--accent)" /><stop offset="1" stopColor="var(--accent-light)" /></linearGradient></defs>
      <text x="75" y="86" textAnchor="middle" fontSize="44" fontWeight={900} fontStyle="italic" fill="#fff">{value}</text>
      <text x="75" y="111" textAnchor="middle" fontSize="15" fill="rgba(255,255,255,0.6)">/100</text>
    </svg>
  );
}

const ROUND_BTN: React.CSSProperties = { background: 'var(--hc-round-bg)', border: '1px solid var(--hc-round-border)' };

function PhotoCard({ href, img, icon: Icon, iconColor = AMBER, title, sub }: { href: string; img: string; icon: React.ElementType; iconColor?: string; title: string; sub: string }) {
  return (
    <Link href={href} className="relative rounded-[15px] overflow-hidden h-[99px] active:scale-[.98] transition-transform" style={GLOW_CARD}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={img} alt="" className="hc-photo absolute right-0 top-0 h-[68%] w-[64%] object-cover"
        style={{ maskImage: 'linear-gradient(90deg, transparent 0%, #000 35%)', WebkitMaskImage: 'linear-gradient(90deg, transparent 0%, #000 35%)' }} />
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-[55%]" style={{ background: 'linear-gradient(180deg, transparent, var(--hc-photo-fade) 55%)' }} />
      <span className="absolute left-[8px] top-[8px] w-[30px] h-[30px] rounded-full flex items-center justify-center" style={ROUND_BTN}>
        <Icon className="w-[15px] h-[15px]" style={{ color: iconColor }} strokeWidth={1.9} />
      </span>
      <p className="absolute left-[10px] top-[56px] text-[11px] font-bold text-white leading-none">{title}</p>
      <p className="absolute left-[10px] right-[32px] top-[69px] text-[8px] text-white/65 leading-[1.15]">{sub}</p>
      <span className="absolute right-[8px] bottom-[8px] w-[21px] h-[21px] rounded-full flex items-center justify-center" style={ROUND_BTN}>
        <ChevronRight className="w-[11px] h-[11px] text-white" strokeWidth={2.5} />
      </span>
    </Link>
  );
}

export function HomeCommand({ name, kcal, kcalGoal, protein, proteinGoal, waterMl, waterGoalMl, workouts, streak, daysSinceWorkout, startHref, sessionsThisWeek, daysPerWeek, onAddWater, onRemoveWater, waterBusy, onAddProtein, onRemoveProtein, proteinBusy }: {
  name: string; kcal: number; kcalGoal: number; protein: number; proteinGoal: number; waterMl: number; waterGoalMl: number; workouts: number; streak: number; daysSinceWorkout?: number | null;
  startHref: string; sessionsThisWeek: number; daysPerWeek: number;
  onAddWater: () => void; onRemoveWater: () => void; waterBusy: boolean;
  /** +10 g protein, logged as a quick food entry. */ onAddProtein?: () => void; onRemoveProtein?: () => void; proteinBusy?: boolean;
}) {
  const { user, profile } = useAuth();
  const { theme } = useTheme();
  const hero = getHeroImage(heroSexFromProfile(profile), theme);
  const { days, loaded } = useHealthHistory(user?.uid, 15);
  const ready = readiness(days);
  const todayKey = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  const todaySteps = (days.get(todayKey) as { steps?: number } | undefined)?.steps;
  const steps = typeof todaySteps === 'number' && todaySteps > 0 ? todaySteps : null;
  const challenge = useHomeChallenge();
  // The watch data arrives a moment after Home opens. Until it does, use the
  // last known readiness from this device, so the card doesn't open on the
  // weekly text and then flip to the watch text a few seconds later.
  const cacheKey = user ? `wf-home-ready-${user.uid}` : null;
  const [cachedScore] = useState<number | null>(() => {
    try { const v = cacheKey ? localStorage.getItem(cacheKey) : null; return v ? Number(v) : null; } catch { return null; }
  });
  useEffect(() => {
    if (!loaded || !cacheKey) return;
    try { if (ready.score != null) localStorage.setItem(cacheKey, String(ready.score)); else localStorage.removeItem(cacheKey); } catch { /* storage blocked */ }
  }, [loaded, cacheKey, ready.score]);
  const readyScore = loaded ? ready.score : cachedScore;
  // Watch readiness when there is any; otherwise this week's sessions as a score.
  const hasWatch = readyScore != null;
  const weekScore = daysPerWeek > 0 ? Math.round(Math.min(1, sessionsThisWeek / daysPerWeek) * 100) : 0;
  const score = hasWatch ? readyScore! : weekScore;
  const headline = hasWatch
    ? (score >= 80 ? "You're in prime shape." : score >= 60 ? 'Solid. Train smart today.' : 'Go lighter today.')
    : (daysPerWeek > 0 && sessionsThisWeek >= daysPerWeek ? 'Week done. Strong work.' : daysPerWeek > 0 ? `${sessionsThisWeek} of ${daysPerWeek} done this week.` : 'Pick a program to start.');
  const sub = hasWatch ? (score >= 60 ? "Ready to crush today's workout?" : 'Recovery is part of the plan.') : 'Train today and keep the week on track.';
  const litres = (waterMl / 1000).toFixed(waterMl % 1000 ? 1 : 0);

  return (
    // 11pt side margins like the design (the page gives 16). The photo hero
    // stays dark in both themes (wf-dark); everything below follows the theme.
    <>
    <HomeDesktop heroDesktop={hero.desktop} name={name} kcal={kcal} kcalGoal={kcalGoal} protein={protein} proteinGoal={proteinGoal} waterMl={waterMl} waterGoalMl={waterGoalMl}
      workouts={workouts} streak={streak} startHref={startHref} sessionsThisWeek={sessionsThisWeek} daysPerWeek={daysPerWeek} steps={steps}
      headline={headline} sub={sub} coachLine={hasWatch ? `${headline} ${sub}` : 'Your weekly report reads your logged sessions, food and recovery.'}
      challenge={challenge ? { id: challenge.id, title: challenge.title } : null}
      onAddWater={onAddWater} onRemoveWater={onRemoveWater} waterBusy={waterBusy} onAddProtein={onAddProtein} onRemoveProtein={onRemoveProtein} proteinBusy={proteinBusy} />
    <div className="hc-root -mx-[5px] wf-only-mobile" style={{ ['--hero-desktop' as string]: `url(${hero.desktop})` }}>
      {/* The hero is dark in dark themes and light in light themes, like the rest of the page. */}
      <div className={themeById(theme).mode === 'dark' ? 'wf-dark' : ''}>
      {/* Hero: runs up under the transparent header; greeting left, athlete right */}
      <div className="home-hero-box relative -mx-[11px] h-[250px] overflow-hidden">
        {/* The theme's colour glowing behind the model, like a studio backlight. */}
        <div aria-hidden className="absolute inset-0" style={{ background: 'radial-gradient(55% 80% at 80% 34%, rgb(var(--accent-rgb)/0.5), rgb(var(--accent-rgb)/0.12) 45%, transparent 72%)' }} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={hero.phone} alt="" fetchPriority="high" className="home-hero-img absolute top-[46px] h-[260px] w-auto max-w-none object-cover" style={{ right: '-30px', ['--hero-light' as string]: `url(${hero.phoneLight})` }} />
        <div aria-hidden className="home-hero-shade absolute inset-0" style={{ background: 'linear-gradient(90deg, var(--background) 18%, rgb(var(--background-rgb)/0) 42%)' }} />
        {/* Darkens the corner under the bell / chat / settings buttons so they read over the art. */}
        <div aria-hidden className="home-hero-shade absolute right-0 top-0 w-[70%] h-[120px] pointer-events-none" style={{ background: 'radial-gradient(ellipse 60% 70% at 80% 25%, rgba(0,0,0,0.65), transparent 75%)' }} />
        <div aria-hidden className="home-hero-shade absolute inset-x-0 bottom-0 h-14" style={{ background: 'linear-gradient(180deg, rgb(var(--background-rgb)/0), var(--background))' }} />
        <div className="absolute left-[24px] top-[96px]">
          <h1 className="text-[22px] font-bold text-white tracking-[-0.01em] leading-none">Hello {name}<span aria-hidden className="ml-3 text-[17px] align-[2px]">👑</span></h1>
          <p className="text-[14px] text-white/70 mt-[9px] leading-none">Discipline builds freedom.</p>
          <span aria-hidden className="block mt-[14px] h-[2px] w-[70px] rounded-full" style={{ background: AMBER, boxShadow: '0 0 6px rgb(var(--accent-rgb)/0.8)' }} />
        </div>
      </div>
      </div>

      {/* Readiness / weekly score: follows the theme */}
      <div data-tour="week" className="hc-streak relative rounded-[20px] h-[178px] overflow-hidden -mt-[14px]" style={GLOW_CARD}>
        {/* Faint mountain behind the right half of the card. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/home/mountain.webp" alt="" aria-hidden className="hc-mtn absolute right-0 top-0 h-full w-[70%] object-cover object-right opacity-70 pointer-events-none" style={{ maskImage: 'linear-gradient(90deg, transparent 0%, #000 45%)', WebkitMaskImage: 'linear-gradient(90deg, transparent 0%, #000 45%)' }} />
        <span className="absolute left-[22px] top-[17px] flex items-center gap-[7px] text-[9.5px] font-semibold tracking-[0.04em] text-white/75 uppercase">
          <Flame className="w-[15px] h-[15px] text-accent" strokeWidth={2} /> Your streak
        </span>
        <span className="absolute right-[14px] top-[11px] h-[20px] px-[8px] rounded-full flex items-center gap-[4px] text-[7.5px] font-bold text-white" style={ROUND_BTN}>
          <Sparkles className="w-[10px] h-[10px] text-accent" /> AI COACH
        </span>
        {/* Streak: the flame with the day count over it. */}
        <div className="absolute left-[14px] top-[34px] w-[136px] h-[130px]">
          <StreakFlame lit={streak > 0} days={daysSinceWorkout ?? 0} />
          <div className="absolute inset-0 flex flex-col items-center justify-center pt-3">
            <span className="text-[46px] font-black italic text-white leading-none" style={{ textShadow: 'var(--hc-num-shadow)' }}>{streak}</span>
            <span className="text-[10px] font-bold text-white/85 uppercase tracking-[0.18em] mt-1" style={{ textShadow: '0 1px 6px rgba(0,0,0,0.8)' }}>{streak === 1 ? 'day' : 'days'}</span>
          </div>
        </div>
        <div aria-hidden className="absolute left-[164px] top-[44px] bottom-[20px] w-px bg-white/10" />
        <div className="absolute left-[184px] right-[14px] top-[44px]">
          <p className="text-[17px] font-bold text-white leading-[1.15]">{headline}</p>
          <p className="text-[11px] text-white/60 mt-[8px] leading-[1.3]">{sub}</p>
          <Link href={startHref} className="mt-[13px] h-[37px] rounded-full flex items-center justify-center gap-[10px] whitespace-nowrap text-[9.5px] font-bold text-black active:scale-[.98] transition-transform"
            style={{ background: 'linear-gradient(180deg, var(--accent-light), var(--accent))', boxShadow: '0 0 16px rgb(var(--accent-rgb) / 0.55), inset 0 1px 0 rgba(255,255,255,0.4)' }}>
            <Play className="w-[13px] h-[13px] fill-black" /> START WORKOUT <ChevronRight className="w-[13px] h-[13px]" strokeWidth={2.6} />
          </Link>
        </div>
      </div>


      {/* Today's numbers */}
      <div data-tour="today" className="grid grid-cols-4 rounded-[17px] h-[80px] mt-[11px] items-center" style={{ ...GLOW_CARD, background: 'var(--hc-strip-bg)', boxShadow: 'var(--hc-strip-shadow)' }}>
        {[
          { icon: Flame, color: AMBER, label: 'Calories', value: kcal.toLocaleString(), unit: `/${kcalGoal}` },
          steps != null
            ? { icon: Footprints, color: '#D4D4D4', label: 'Steps', value: steps.toLocaleString(), unit: '/10k' }
            : { icon: CalendarCheck, color: '#D4D4D4', label: 'This week', value: `${sessionsThisWeek}/${daysPerWeek || '–'}`, unit: 'sessions' },
          { icon: Dumbbell, color: '#D4D4D4', label: 'Workouts', value: String(workouts), unit: 'Total' },
          { icon: Beef, color: '#F87171', label: 'Protein', value: String(protein), unit: proteinGoal ? `/${proteinGoal}g` : 'g' },
        ].map((x, i) => (
          <div key={x.label} className="flex flex-col items-center text-center h-[60px] justify-between" style={i ? { borderLeft: '1px solid var(--hc-divider)' } : undefined}>
            <x.icon className="w-[17px] h-[17px]" style={{ color: x.color }} strokeWidth={1.9} />
            <span className="text-[7.5px] font-medium text-white/70 uppercase leading-none">{x.label}</span>
            <span className="text-[16px] font-black italic text-white leading-none tabular-nums">{x.value}</span>
            <span className="text-[10px] text-white/65 leading-none">{x.unit}</span>
          </div>
        ))}
      </div>

      {/* Nutrition / Hydration / Recovery */}
      <div data-tour="tiles" className="grid grid-cols-3 gap-[7px] mt-[15px]">
        <PhotoCard href="/nutrition" img="/home/nutrition.webp" icon={Utensils} title="Nutrition" sub="Fuel your goals" />
        <PhotoCard href="/nutrition#water" img="/home/hydration.webp" icon={Droplet} iconColor="#3B9BFF" title="Hydration" sub="Stay optimal" />
        <PhotoCard href="/breathing" img="/home/recovery.webp" icon={Flower2} title="Recovery" sub="Recharge stronger" />
      </div>

      {/* Today's challenge + protein and water. No fixed heights: the two
          small cards set the row's height and the challenge card stretches to
          match, so the three always share a top and a bottom edge. (With a
          fixed 119px the small cards overflowed and hung below the big one.) */}
      <div data-tour="quick" className="grid gap-[11px] mt-[18px] items-stretch" style={{ gridTemplateColumns: '213fr 145fr' }}>
        <Link href={challenge ? `/community/challenges/${challenge.id}` : '/community/challenges'} className="relative rounded-[17px] min-h-[119px] h-full active:scale-[.98] transition-transform" style={GLOW_CARD}>
          <span className="absolute left-[15px] top-[14px] flex items-center gap-[12px] text-[9px] font-semibold tracking-[0.03em] text-white/70 uppercase"><Trophy className="w-[15px] h-[15px] text-accent" strokeWidth={2} /> Today&apos;s challenge</span>
          <p className="absolute left-[15px] right-[12px] top-[40px] text-[14px] font-bold text-white leading-none truncate">{challenge?.title ?? 'Pick a challenge'}</p>
          <p className="absolute left-[15px] right-[40px] top-[60px] text-[10px] text-white/65 leading-[1.3]">Hit your target pace and push your limits.</p>
          <span className="absolute left-[15px] bottom-[17px] text-[9px] text-white/85 leading-none">{challenge ? 'Live now' : 'Browse'}</span>
          <span aria-hidden className="absolute left-[15px] right-[45px] bottom-[12px] h-[2px] rounded-full bg-white/12" />
          <span className="absolute right-[12px] bottom-[10px] w-[23px] h-[23px] rounded-full flex items-center justify-center" style={ROUND_BTN}><ChevronRight className="w-[12px] h-[12px] text-white" strokeWidth={2.5} /></span>
        </Link>
        <div className="flex flex-col gap-[8px] min-h-[119px]">
          {/* Protein today */}
          <div className="relative flex-1 rounded-[15px] px-[12px] py-[9px] flex flex-col justify-between gap-[5px]" style={GLOW_CARD}>
            <div className="flex items-center justify-between">
              <Link href="/nutrition" className="flex items-center gap-[6px] text-[8.5px] font-semibold tracking-[0.03em] text-white/70 uppercase"><Beef className="w-[13px] h-[13px] text-[#F87171]" strokeWidth={2} /> Protein</Link>
              <span className="flex gap-[5px]">
              {onRemoveProtein && <button type="button" onClick={onRemoveProtein} disabled={proteinBusy || !protein} aria-label="Remove 10 g protein" className="w-[20px] h-[20px] rounded-full flex items-center justify-center disabled:opacity-35 active:scale-90 transition-transform" style={ROUND_BTN}><Minus className="w-[10px] h-[10px] text-white" strokeWidth={2.6} /></button>}
              {onAddProtein && <button type="button" onClick={onAddProtein} disabled={proteinBusy} aria-label="Add 10 g protein" className="w-[20px] h-[20px] rounded-full flex items-center justify-center disabled:opacity-35 active:scale-90 transition-transform" style={{ background: 'rgba(248,113,113,0.18)', border: '1px solid rgba(248,113,113,0.55)' }}><Plus className="w-[10px] h-[10px] text-[#FCA5A5]" strokeWidth={2.6} /></button>}
              </span>
            </div>
            <p className="leading-none"><span className="text-[17px] font-black italic text-white tabular-nums">{protein}</span><span className="text-[9px] text-white/55"> {proteinGoal ? `/${proteinGoal} g` : 'g'}</span></p>
            <span aria-hidden className="block h-[3px] rounded-full bg-white/10 overflow-hidden"><span className="block h-full rounded-full" style={{ width: `${proteinGoal ? Math.min(100, (protein / proteinGoal) * 100) : 0}%`, background: '#F87171', boxShadow: '0 0 6px rgba(248,113,113,0.8)' }} /></span>
          </div>
          {/* Water today, with − / + */}
          <div className="relative flex-1 rounded-[15px] px-[12px] py-[9px] flex flex-col justify-between gap-[5px]" style={GLOW_CARD}>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-[6px] text-[8.5px] font-semibold tracking-[0.03em] text-white/70 uppercase"><Droplet className="w-[13px] h-[13px] text-[#3B9BFF]" strokeWidth={2} /> Water</span>
              <span className="flex gap-[5px]">
                <button type="button" onClick={onRemoveWater} disabled={waterBusy || !waterMl} aria-label="Remove water" className="w-[20px] h-[20px] rounded-full flex items-center justify-center disabled:opacity-35" style={ROUND_BTN}><Minus className="w-[10px] h-[10px] text-white" strokeWidth={2.6} /></button>
                <button type="button" onClick={onAddWater} disabled={waterBusy} aria-label="Add water" className="w-[20px] h-[20px] rounded-full flex items-center justify-center disabled:opacity-35 active:scale-90 transition-transform" style={{ background: 'rgba(59,155,255,0.18)', border: '1px solid rgba(59,155,255,0.55)' }}><Plus className="w-[10px] h-[10px] text-[#7DBBFF]" strokeWidth={2.6} /></button>
              </span>
            </div>
            <p className="leading-none"><span className="text-[17px] font-black italic text-white tabular-nums">{litres}</span><span className="text-[9px] text-white/55"> /{(waterGoalMl / 1000).toFixed(waterGoalMl % 1000 ? 1 : 0)}L</span></p>
            <span aria-hidden className="block h-[3px] rounded-full bg-white/10 overflow-hidden"><span className="block h-full rounded-full" style={{ width: `${waterGoalMl ? Math.min(100, (waterMl / waterGoalMl) * 100) : 0}%`, background: '#3B9BFF', boxShadow: '0 0 6px rgba(59,155,255,0.8)' }} /></span>
          </div>
        </div>
      </div>
    </div>
    </>
  );
}

/**
 * The streak flame, one drawing for every theme, coloured from the theme's
 * accent family. Out (no streak yet, or a missed day): a cold, charcoal flame
 * with one dim ember at its base.
 */
function StreakFlame({ lit, days }: { lit: boolean; days: number }) {
  // Trained today: full size. Each day without a session shrinks it, until
  // the streak dies and it goes out.
  const size = lit ? [1, 0.86, 0.72, 0.6, 0.5][Math.min(Math.max(days, 0), 4)] : 0.8;
  // Real fire colours on every theme: the flame never takes the theme's accent.
  const outer = lit ? ['#FFB347', '#FF6A00', '#C2260A'] : ['#8A8A8E', '#5E5E63', '#3A3A3E'];
  const mid = lit ? ['#FFE48A', '#FF9A1F'] : ['#A3A3A8', '#6E6E73'];
  const inner = lit ? ['#FFFFF4', '#FFE27A'] : ['#C2C2C6', '#88888D'];
  const O = 'M62 4c6 20-4 30-14 42-6-8-8-16-7-24C22 38 10 60 10 86c0 32 22 58 50 58s50-24 50-56c0-20-9-36-20-48 1 10-2 18-8 24C84 44 78 20 62 4z';
  const M = 'M60 46c4 14-6 22-12 32-4-5-6-10-6-15-9 10-14 22-14 34 0 22 14 40 32 40s32-17 32-38c0-13-6-24-13-32 0 7-2 12-6 16-1-13-5-27-13-37z';
  const I = 'M60 86c2 9-5 13-8 20-3-3-4-6-4-9-5 6-7 12-7 18 0 13 8 23 19 23s19-10 19-22c0-8-4-15-8-20 0 4-1 8-4 10-1-7-3-14-7-20z';
  return (
    <svg viewBox="-10 -10 140 170" aria-hidden className={`hc-flame-v absolute left-1/2 top-0 h-full w-auto overflow-visible${lit ? ' is-lit' : ''}`}
      style={{ transform: `translateX(-50%) scale(${size})`, transformOrigin: '50% 90%', transition: 'transform .6s ease', opacity: lit ? 1 : 0.75 }}>
      <defs>
        <linearGradient id="sfo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={outer[0]} stopOpacity={lit ? 0.85 : 1} /><stop offset=".5" stopColor={outer[1]} /><stop offset="1" stopColor={outer[2]} /></linearGradient>
        <linearGradient id="sfm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={mid[0]} stopOpacity={lit ? 0.9 : 1} /><stop offset="1" stopColor={mid[1]} /></linearGradient>
        <radialGradient id="sfi" cx=".5" cy=".75" r=".7"><stop offset="0" stopColor={inner[0]} /><stop offset="1" stopColor={inner[1]} /></radialGradient>
        <radialGradient id="sfg" cx=".5" cy=".7" r=".5"><stop offset="0" stopColor="#FF8A1F" stopOpacity=".55" /><stop offset="1" stopColor="#FF5A00" stopOpacity="0" /></radialGradient>
        {/* Live fire: animated noise pushes the edges about, so the tongues lick and waver. */}
        <filter id="sfx" x="-30%" y="-30%" width="160%" height="160%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035 0.09" numOctaves="2" seed="3" result="n">
            <animate attributeName="baseFrequency" dur="3.2s" values="0.035 0.09;0.045 0.12;0.032 0.08;0.035 0.09" repeatCount="indefinite" />
          </feTurbulence>
          <feOffset in="n" dy="0" result="m"><animate attributeName="dy" dur="1.6s" values="0;-40" repeatCount="indefinite" /></feOffset>
          <feDisplacementMap in="SourceGraphic" in2="m" scale="9" xChannelSelector="R" yChannelSelector="G" result="d" />
          <feGaussianBlur in="d" stdDeviation=".6" />
        </filter>
        <filter id="sfb" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="7" /></filter>
      </defs>
      {lit && <ellipse cx="60" cy="100" rx="58" ry="62" fill="url(#sfg)" className="sf-glow" />}
      <g filter={lit ? 'url(#sfx)' : undefined}>
        {lit && <path d={O} fill="#FF6A00" opacity=".55" filter="url(#sfb)" />}
        <path className="sf-o" fill="url(#sfo)" d={O} />
        <path className="sf-m" fill="url(#sfm)" fillOpacity={lit ? 1 : 0.55} d={M} />
        <path className="sf-i" fill="url(#sfi)" fillOpacity={lit ? 1 : 0.4} d={I} />
      </g>
      {!lit && <ellipse className="sf-ember" cx="60" cy="134" rx="9" ry="3.5" fill="#FF6A00" opacity=".55" />}
    </svg>
  );
}
