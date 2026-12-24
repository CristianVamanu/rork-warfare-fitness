'use client';

/**
 * Ripz for anyone, no account: pick or spin for a pack, rip it, get the number.
 * It is the front door the reels point at. The first three packs and sharing
 * are free; after that the wheel gives way to the signup offer. Also,
 * saving reps and a best pull is what an account is for, so "Save it" leads
 * into signup and lands the new member on their own Ripz page. A signed-in
 * member who opens this URL is sent straight to that page.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Volume2, VolumeX, RotateCcw, ChevronRight, ArrowLeft } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/Button';
import { funnelHit } from '@/lib/funnel';
import { isValidReferralCode } from '@/lib/referral';
import { rollChallenge, levelRange, tierOdds, RIPZ_LEVELS, RIPZ_MOVES, RIPZ_PACKS, RIPZ_MAX, type RipzChallenge, type RipzPackDef } from '@/lib/ripz';
import { RipzPack } from '@/components/ripz/RipzPack';
import { useRipzLevel } from '@/components/ripz/RipzLevelPicker';
import { RipzAudio } from '@/components/ripz/ripzAudio';
import { RipzShare } from '@/components/ripz/RipzShare';
import { RipzPlankTimer } from '@/components/ripz/RipzPlankTimer';
import { SlashNav, Arrow } from '@/components/public/SlashNav';
import s from '@/components/public/slash.module.css';
import { useFan } from '@/components/public/useFan';
import { RipzFan } from './RipzFan';

const MUTE_KEY = 'wf.ripz.muted';
// Visitors get this many packs; after that, ripping more needs an account.
// Counted in this browser only. Someone who clears their storage gets three
// more, which is fine: the cap is a nudge to join, not a lock.
const FREE_PACKS = 3;
const USED_KEY = 'wf.ripz.freeUsed';

export function RipzPublic({ appName }: { appName: string }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const audio = useMemo(() => new RipzAudio(), []);
  const [level, setLevel] = useRipzLevel();
  const [muted, setMuted] = useState(false);
  const [pack, setPack] = useState<RipzPackDef | null>(null);
  const [challenge, setChallenge] = useState<RipzChallenge | null>(null);
  const [packKey, setPackKey] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const last = useRef<RipzChallenge | null>(null);
  // null until read from storage, so the buttons never flash for someone already capped.
  const [used, setUsed] = useState<number | null>(null);
  const actions = useRef<HTMLDivElement>(null);

  // The pull a friend shared, if this visit came from their link.
  const friend = useMemo(() => {
    const n = Number(params.get('n')); const move = RIPZ_MOVES.find((m) => m.id === params.get('m'));
    return move && Number.isInteger(n) && n >= 5 && n <= (move.id === 'plank' ? 300 : RIPZ_MAX) ? { n, move } : null;
  }, [params]);
  const ref = params.get('ref');
  const joinHref = `/onboarding?next=${encodeURIComponent('/ripz/play')}${isValidReferralCode(ref) ? `&ref=${ref}` : ''}`;

  useEffect(() => { if (!loading && user) router.replace('/ripz/play'); }, [loading, user, router]);
  useEffect(() => {
    funnelHit('ripz');
    try { setUsed(Math.max(0, Number(localStorage.getItem(USED_KEY)) || 0)); } catch { setUsed(0); }
    try { const m = localStorage.getItem(MUTE_KEY) === '1'; setMuted(m); audio.muted = m; } catch { /* private mode */ }
    return () => audio.close();
  }, [audio]);
  useEffect(() => {
    if (!revealed) return;
    funnelHit('ripz_rip');
    // A pack counts once it has been opened, not when it is picked.
    setUsed((u) => { const n = (u ?? 0) + 1; try { localStorage.setItem(USED_KEY, String(n)); } catch { /* private mode */ } return n; });
    actions.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [revealed]);
  const left = Math.max(0, FREE_PACKS - (used ?? 0));
  const capped = used !== null && left === 0;
  useEffect(() => { if (capped && !pack) funnelHit('ripz_cap'); }, [capped, pack]);

  function toggleMute() {
    const m = !muted; setMuted(m); audio.muted = m;
    try { localStorage.setItem(MUTE_KEY, m ? '1' : '0'); } catch { /* private mode */ }
  }
  function pick(p: RipzPackDef) {
    const next = rollChallenge(last.current, Math.random, p.moveId, level); last.current = next;
    setPack(p); setChallenge(next); setRevealed(false); setPackKey((k) => k + 1);
  }
  function again() { setPack(null); setChallenge(null); setRevealed(false); window.scrollTo(0, 0); }

  const fan = useFan(RIPZ_PACKS.length, audio, (i) => pick(RIPZ_PACKS[i]));
  const [lo, hi] = levelRange(level);
  const mute = (
    <button type="button" onClick={toggleMute} aria-label={muted ? 'Turn sound on' : 'Turn sound off'} className={s.mute}>
      {muted ? <VolumeX aria-hidden className="w-5 h-5" /> : <Volume2 aria-hidden className="w-5 h-5" />}
    </button>
  );
  const safe = <p className={`${s.safe} grid`}>General fitness for healthy adults. Stop if anything hurts, and check with a doctor before starting if you have a health condition.</p>;
  const pulled = friend && (friend.move.id === 'plank'
    ? `a ${friend.n >= 60 ? `${Math.floor(friend.n / 60)}:${String(friend.n % 60).padStart(2, '0')}` : `${friend.n}-second`} plank`
    : `${friend.n} ${friend.move.name.toLowerCase()}`);

  return (
    <div className={pack ? `${s.page} ${s.open}` : s.page}>
      <div aria-hidden className={s.slab} />
      <div className={s.in}>
        <SlashNav here="/ripz" appName={appName} />
        <main>
          {pack && challenge ? (
            <div className={s.rip}>
              {mute}
              <button type="button" onClick={again} className={s.back}><ArrowLeft aria-hidden className="w-5 h-5" /> All packs</button>
              <h1 className={s.eye}>{pack.label} pack</h1>
              <div className={`${s.stage} ${revealed ? 'mb-16' : 'mb-28'}`}>
                <RipzPack pack={pack} challenge={challenge} audio={audio} packKey={packKey} onRevealed={() => setRevealed(true)} onBack={again} />
              </div>
              {revealed && (
                <div ref={actions} className="space-y-2 wf-rise scroll-mb-10">
                  {challenge.move.unit === 'seconds' && <RipzPlankTimer seconds={challenge.count} audio={audio} />}
                  <RipzShare challenge={challenge} />
                  <Link href={joinHref} onClick={() => funnelHit('ripz_join')} className="block">
                    <Button fullWidth>Save my reps. Start free <ChevronRight className="w-4 h-4" /></Button>
                  </Link>
                  {!capped && <Button fullWidth variant="ghost" onClick={again}><RotateCcw className="w-4 h-4" /> Rip another pack ({left} left)</Button>}
                  <p className="text-center text-sm">An account keeps your packs, total reps and best pull, and gives you a full training program.</p>
                </div>
              )}
              {safe}
            </div>
          ) : (
            <>
              <div className={s.ripz}>
                <div className={s.head}>
                  {mute}
                  <p className={s.eye}>Ripz. Free, no account</p>
                  <h1 className={s.h1}><span>Rip a pack.</span> <b>Do the reps.</b></h1>
                  {pulled && !capped
                    ? <p className={s.friend}>Your friend pulled {pulled}. <span>What do you get?</span></p>
                    : <p className={s.sub}>Pick your level, then a pack. Rip it open and do what it deals.</p>}
                </div>
                <RipzFan fan={fan} still={capped} />
                <div className={s.ctl}>
                  {capped ? (
                    <div className={s.cap}>
                      <p className={s.eye}>That was your {FREE_PACKS} free packs</p>
                      <h2 className={s.h3}>Keep ripping with an account</h2>
                      <p>Unlimited packs, your reps and best pull saved, and a training program matched to you.</p>
                      <Link href={joinHref} onClick={() => funnelHit('ripz_join')} className={s.cta}>Start free <Arrow /></Link>
                      <Link href="/login">Already a member? Sign in</Link>
                    </div>
                  ) : (
                    <>
                      <div role="radiogroup" aria-label="Your level" className={s.level}>
                        {RIPZ_LEVELS.map((l) => <button key={l.id} type="button" role="radio" aria-checked={level === l.id} onClick={() => setLevel(l.id)}>{l.label}</button>)}
                      </div>
                      <div className={`${s.row} grid gap-2.5`}>
                        <button type="button" className={s.cta} disabled={fan.spinning || used === null} onClick={fan.pick}>Rip {RIPZ_PACKS[fan.index].label} <Arrow /></button>
                        <button type="button" className={s.ghost} disabled={fan.spinning || used === null} onClick={fan.spin}>{fan.spinning ? 'Spinning…' : 'Spin for random'}</button>
                      </div>
                      <p className={s.left}>{lo} to {hi} reps at this level. {used !== null && `${left} free ${left === 1 ? 'pack' : 'packs'} left.`}</p>
                    </>
                  )}
                </div>
              </div>
              <section className={s.deal}>
                <h2 className={s.eye}>What a pack can deal</h2>
                <dl>{tierOdds(level).map((t) => <div key={t.id}><dt>{t.label}</dt><dd className={s.pct}>{t.percent}%</dd><dd>{t.reps} reps</dd></div>)}</dl>
              </section>
              <div className={s.ends}>
              <Link href={joinHref} onClick={() => funnelHit('ripz_join')} className={s.join}>
                <span><b>Ripz is one part of Warfare Fitness</b>A program matched to you, every session written out. Two minutes to get yours.</span>
                <ChevronRight aria-hidden className="w-5 h-5" />
              </Link>
              {safe}
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
