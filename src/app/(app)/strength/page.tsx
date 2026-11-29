'use client';
export const dynamic = 'force-dynamic';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Lock, ChevronRight, ChevronDown, Trophy, Mountain, Users, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { getStrengthMe, saveStrengthSettings, COUNTRY_CODES, countryName, challengeBadgeSrc, type StrengthMe } from '@/lib/strength/client';
import { useAuth } from '@/contexts/AuthContext';
import { rankIndex } from '@/lib/strength/engine';
import { STRENGTH_ACHIEVEMENTS } from '@/lib/strength/achievements';
import { RankBadge, RankProgress, Leaderboard } from '@/components/strength/StrengthBits';
import { LogLift } from '@/components/strength/LogLift';

export default function StrengthPage() {
  const role = useAuth().profile?.role;
  const [me, setMe] = useState<StrengthMe | null>(null);
  const [error, setError] = useState('');
  const [board, setBoard] = useState('overall');
  const [saving, setSaving] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => { getStrengthMe().then(setMe).catch((e) => setError((e as Error).message)); }, []);

  const save = async (patch: Parameters<typeof saveStrengthSettings>[0]) => {
    if (!me) return;
    setSaving(true);
    try { const { profile } = await saveStrengthSettings(patch); setMe({ ...me, profile: { ...me.profile, ...profile, sex: me.profile.sex, band: me.profile.band } }); }
    catch (e) { toast.error((e as Error).message); }
    setSaving(false);
  };

  if (error) return <div className="min-h-screen"><Header title="Strength Ranks" showBack /><p className="px-4 py-10 text-center text-sm text-text-secondary">{error}</p></div>;
  if (!me) return <div className="min-h-screen"><Header title="Strength Ranks" showBack /><div className="px-4 py-6 space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-24 rounded-2xl bg-surface-elevated animate-pulse" />)}</div></div>;

  const { config: cfg, profile } = me;
  const lifts = Object.values(cfg.exercises).filter((m) => m.enabled);
  const byId = Object.fromEntries(me.ratings.map((r) => [r.exerciseId, r]));
  const ranked = me.ratings.filter((r) => cfg.exercises[r.exerciseId]?.enabled);
  const top = ranked.reduce<number>((m, r) => Math.max(m, r.best.score), 0);
  const overallRank = profile.overall ? rankIndex(profile.overall, cfg.ranks) : null;
  const compoundCount = lifts.filter((m) => m.compound && byId[m.id]).length;
  const needsProfile = !profile.sex || !me.bodyweightKg;

  return (
    <div className="min-h-screen pb-28">
      <Header title="Strength Ranks" showBack />
      <div className="px-4 pb-5 space-y-5 max-w-3xl mx-auto">
        <section className="sr-hero wf-dark" aria-label="Strength Ranks">
          <h1><span className="sr-hero-a">Strength</span><span className="sr-hero-b">Ranks</span></h1>
          <p>Train. Improve. Climb.</p>
        </section>
        <Card className="p-5 sr-main">
          <p className="sr-h">My strength</p>
          <div className="flex items-center gap-4 mt-3">
            <RankBadge rank={overallRank ?? 0} size={96} name={overallRank !== null ? cfg.ranks[overallRank].name : undefined} className={overallRank === null ? 'opacity-30 grayscale' : ''} />
            <div className="flex-1 min-w-0">
              {overallRank !== null ? (
                <>
                  <p className="text-3xl font-black text-white leading-none tabular-nums">{profile.overall}<span className="text-sm font-bold text-text-tertiary"> / 1000</span></p>
                  <p className="text-sm font-bold text-white mt-1">{cfg.ranks[overallRank].name} overall</p>
                  <div className="mt-2"><RankProgress score={profile.overall!} cfg={cfg} /></div>
                </>
              ) : (
                <>
                  <p className="text-lg font-black text-white">No overall rank yet</p>
                  <p className="text-sm text-text-secondary mt-1">Get rated in {cfg.overallMinExercises} of the main lifts (bench, squat, deadlift, overhead press, row, pull-up). You have {compoundCount}.</p>
                </>
              )}
            </div>
          </div>
          <div className="grid grid-cols-4 gap-2 mt-4 text-center">
            {[[top ? cfg.ranks[rankIndex(top, cfg.ranks)].name : 'None', 'Highest rank'], [ranked.length, 'Ranked lifts'], [profile.prs, 'Records'], [profile.rankUps, 'Rank-ups']].map(([v, l]) => (
              <div key={String(l)} className="rounded-xl bg-white/5 py-2.5"><p className="text-sm font-black text-white truncate px-1">{v}</p><p className="text-[10px] text-text-tertiary mt-0.5">{l}</p></div>
            ))}
          </div>
          {(me.positions.global || me.positions.country) && (
            <p className="text-xs text-text-secondary mt-3">
              {me.positions.global && <>Global <b className="text-white">#{me.positions.global.position}</b> of {me.positions.global.total}</>}
              {me.positions.country && <> · {countryName(profile.country!)} <b className="text-white">#{me.positions.country.position}</b> of {me.positions.country.total}</>}
            </p>
          )}
        </Card>

        <nav aria-label="Strength sections" className={`grid gap-2 ${role === 'trainer' || role === 'admin' ? 'grid-cols-3' : 'grid-cols-2'}`}>
          {([['/strength/friends', 'Friends', 'Compare lifts', Trophy], ['/strength/challenges', 'Challenges', 'Monthly', Mountain], ...(role === 'trainer' || role === 'admin' ? [['/strength/team', 'Team', 'Your clients', Users] as const] : [])] as const).map(([href, title, sub, Icon]) => (
            <Link key={href} href={href} className={`sr-pill ${role === 'trainer' || role === 'admin' ? 'sr-pill-3' : ''}`}>
              <Icon className="w-5 h-5 text-accent shrink-0" aria-hidden />
              <span className="min-w-0 flex-1"><b>{title}</b><small>{sub}</small></span>
              <ChevronRight className="w-4 h-4 text-accent shrink-0" aria-hidden />
            </Link>
          ))}
        </nav>

        {profile.challengeBadges?.length > 0 && (
          <Card className="p-4">
            <p className="text-xs font-semibold text-text-tertiary uppercase tracking-wide mb-2">Challenge medals</p>
            <div className="flex gap-3 overflow-x-auto">
              {profile.challengeBadges.map((b) => (
                <div key={b.id} className="shrink-0 w-24 text-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={challengeBadgeSrc(b.place, true)} alt={`Place ${b.place}`} className="w-16 h-16 mx-auto" />
                  <p className="text-[10px] text-text-secondary mt-1 leading-tight">{b.title}</p>
                </div>
              ))}
            </div>
          </Card>
        )}

        {needsProfile && (
          <Card className="p-4 border-accent/30">
            <p className="text-sm font-bold text-white">Finish your profile to get ranked</p>
            <p className="text-sm text-text-secondary mt-1">Ratings compare you with lifters of your sex and bodyweight, so we need {[!profile.sex && 'your sex', !me.bodyweightKg && 'your bodyweight'].filter(Boolean).join(' and ')}. Without it no rating is made up.</p>
            <Link href="/profile" className="inline-block mt-2 text-sm font-bold text-accent">Open profile</Link>
          </Card>
        )}

        <section aria-labelledby="lifts-h">
          <div className="flex items-center justify-between gap-3 mb-2">
            <h2 id="lifts-h" className="sr-h">Ranked lifts</h2>
            {!needsProfile && <LogLift lifts={lifts} onLogged={() => { getStrengthMe().then(setMe).catch(() => {}); }} />}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {lifts.map((m) => {
              const r = byId[m.id]; const rank = r ? rankIndex(r.best.score, cfg.ranks) : null;
              return (
                <Link key={m.id} href={`/strength/${m.id}`} className="block">
                  <Card className="p-3.5 flex items-center gap-3 sr-lift">
                    {rank !== null ? <RankBadge rank={rank} size={56} /> : <span className="relative w-14 h-14 shrink-0"><RankBadge rank={0} size={56} className="opacity-25 grayscale" /><Lock className="absolute inset-0 m-auto w-4 h-4 text-text-secondary" aria-hidden /></span>}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-white truncate">{m.name}</p>
                      {r && rank !== null ? (
                        <>
                          <p className="text-xs text-text-secondary"><b className="text-white tabular-nums">{r.best.score}</b> · {cfg.ranks[rank].name}{r.review ? ' · being checked' : ''}</p>
                          <div className="mt-1.5"><RankProgress score={r.best.score} cfg={cfg} /></div>
                        </>
                      ) : <p className="text-xs text-text-secondary">Log a working set to get rated</p>}
                    </div>
                    <ChevronRight className="w-4 h-4 text-accent" aria-hidden />
                  </Card>
                </Link>
              );
            })}
          </div>
          <p className="text-[11px] text-text-tertiary mt-2 leading-relaxed">Standards are version {cfg.version}, provisional: set by Warfare Fitness as a starting point and recalibrated as members log more sets. Dumbbell and machine lifts are tracked in your history but not ranked, because loads are not comparable between machines.</p>
        </section>

        <section aria-labelledby="board-h">
          <h2 id="board-h" className="sr-h mb-2">Leaderboards</h2>
          <Card className="p-4">
            {!profile.public && (
              <div className="mb-3 rounded-xl bg-accent/10 border border-accent/30 p-3">
                <p className="text-sm font-bold text-white">You are not on the leaderboards</p>
                <p className="text-xs text-text-secondary mt-0.5">Joining shows your name, photo, country and ratings to other members. You can leave at any time.</p>
                <button disabled={saving} onClick={() => save({ public: true })} className="mt-2 px-4 py-2 rounded-xl bg-accent text-black text-sm font-black disabled:opacity-50">Join the leaderboards</button>
              </div>
            )}
            <label className="block text-xs text-text-secondary mb-2">Board
              <select value={board} onChange={(e) => setBoard(e.target.value)} className="mt-1 w-full rounded-xl bg-surface-elevated border border-white/10 px-3 py-2.5 text-sm text-white">
                <option value="overall">Overall strength</option>
                {lifts.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </label>
            <Leaderboard key={`${board}-${profile.public}-${profile.country}`} me={me} exercise={board} />
          </Card>
        </section>

        <section aria-labelledby="ach-h">
          <h2 id="ach-h" className="sr-h mb-2">Strength achievements</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {STRENGTH_ACHIEVEMENTS.map((a) => {
              const got = !!profile.achievements[a.id];
              return (
                <Card key={a.id} className={`p-3 text-center ${got ? 'border-accent/30 bg-accent/5' : 'opacity-50'}`}>
                  <p className="text-xs font-black text-white uppercase tracking-wide">{a.name}</p>
                  <p className="text-[10px] text-text-secondary mt-1 leading-snug">{a.desc}</p>
                  <p className={`text-[10px] font-bold mt-1 ${got ? 'text-accent' : 'text-text-tertiary'}`}>{got ? 'Unlocked' : 'Locked'}</p>
                </Card>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="set-h">
          <Card className="p-0 overflow-hidden">
            <button type="button" onClick={() => setShowSettings((v) => !v)} aria-expanded={showSettings} aria-controls="sr-settings" className="w-full flex items-center gap-3 px-4 py-4 text-left">
              <ShieldCheck className="w-5 h-5 text-accent shrink-0" aria-hidden />
              <h2 id="set-h" className="flex-1 text-base font-bold text-white">Privacy and notifications</h2>
              <ChevronDown className={`w-4 h-4 text-accent transition-transform ${showSettings ? 'rotate-180' : ''}`} aria-hidden />
            </button>
            {showSettings && (
              <div id="sr-settings" className="px-4 pb-4 space-y-3 border-t border-white/5 pt-3">
            {([['Show me on leaderboards', profile.public, (v: boolean) => save({ public: v })],
              ['Notify me when I reach a new rank', profile.notify.rankUp, (v: boolean) => save({ notify: { ...profile.notify, rankUp: v } })],
              ['Notify me when I am close to the next rank', profile.notify.near, (v: boolean) => save({ notify: { ...profile.notify, near: v } })]] as const).map(([label, on, set]) => (
              <label key={label} className="flex items-center justify-between gap-3 text-sm text-white">
                <span>{label}</span>
                <input type="checkbox" checked={on} disabled={saving} onChange={(e) => set(e.target.checked)} className="w-5 h-5 accent-[#F5A623]" />
              </label>
            ))}
            <label className="block text-sm text-white">Country (for country leaderboards)
              <select value={profile.country ?? ''} disabled={saving} onChange={(e) => save({ country: e.target.value || null })} className="mt-1 w-full rounded-xl bg-surface-elevated border border-white/10 px-3 py-2.5 text-sm text-white">
                <option value="">Not set</option>
                {COUNTRY_CODES.map((c) => [c, countryName(c)] as const).sort((a, b) => a[1].localeCompare(b[1])).map(([c, n]) => <option key={c} value={c}>{n}</option>)}
              </select>
            </label>
              </div>
            )}
          </Card>
        </section>
      </div>
    </div>
  );
}
