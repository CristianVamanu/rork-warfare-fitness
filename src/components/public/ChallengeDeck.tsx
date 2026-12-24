'use client';

/**
 * Every open challenge in one fan of packs. The words and the join button
 * beside it follow the pack in front, so there is nothing to scroll back to.
 * On /challenges it opens on the lead challenge under the page's headline;
 * on a shared link it opens on that challenge, and the address follows the
 * fan so the link copied is always the one on screen.
 */
import { useEffect, useMemo, useRef } from 'react';
import { ringOffset } from '@/lib/freePlanPick';
import { packLabel } from '@/components/challenges/PrintedPack';
import { ChallengeJoinCTA } from '@/components/community/ChallengeJoinCTA';
import { RipzAudio } from '@/components/ripz/ripzAudio';
import type { PublicChallenge } from '@/lib/challengesPublic';
import { ChallengeMeta } from './ChallengeCard';
import { pose, useFan } from './useFan';
import s from './slash.module.css';

export function ChallengeDeck({ items, start = 0, shared, refCode = null, from = null }: {
  items: PublicChallenge[]; start?: number;
  /** Opened from one challenge's own address, rather than the list. */
  shared?: boolean; refCode?: string | null;
  /** First name of the member who sent the link. */
  from?: string | null;
}) {
  const audio = useMemo(() => { const a = new RipzAudio(); a.muted = true; return a; }, []); // No sound here, only the buzz.
  const join = useRef<HTMLDivElement>(null);
  const fan = useFan(items.length, audio, () => join.current?.querySelector('a')?.click(), start);
  const { place, index } = fan;
  const c = items[index];
  useEffect(place, [place]);
  const seen = useRef(index);
  useEffect(() => {
    if (!shared || seen.current === index) return;
    seen.current = index;
    window.history.replaceState(null, '', `/challenges/${c.id}${window.location.search}`);
    document.title = `${c.title} — Warfare Fitness challenge`;
  }, [shared, index, c]);

  const only = items.length === 1;
  return (
    <>
      <div className={`${s.ripz} ${s.deck}`}>
        <div className={s.head}>
          {shared ? <Stack items={items} index={index}>{(it, on) => <><p className={s.eye}>{it.status === 'live' ? 'Live challenge' : 'Closed challenge'}{it.category && `, ${it.category}`}</p><Title t={it.title} main={on} /></>}</Stack>
            : <><p className={s.eye}>Challenges</p><h1 className={s.h1}><span>Talk is free.</span> <b>Proof is earned.</b></h1></>}
        </div>
        <div className={s.fan} role="group" aria-label="Challenges" {...(only ? {} : fan.bind)}>
          {items.map((it, i) => (
            <button key={it.id} type="button" style={pose(ringOffset(i, start, items.length, true))} tabIndex={i === index ? 0 : -1}
              aria-label={i === index ? `${it.title}: ${it.status === 'live' ? 'enter' : 'join'}` : `Bring ${it.title} to the front`} onClick={only ? fan.pick : fan.press(i)}>
              <Pack c={it} front={i === index} />
            </button>
          ))}
        </div>
        <div className={`${s.ctl} ${s.say}`}>
          {from && index === start && <p className={s.friend}><span>{from}</span> entered this and sent it to you.</p>}
          <div aria-live="polite">
            <Stack items={items} index={index}>{(it) => <>{!shared && <h2 className={s.h3}>{it.title}</h2>}<p>{it.brief}</p><ChallengeMeta c={it} /></>}</Stack>
          </div>
          <div ref={join}><ChallengeJoinCTA challengeId={c.id} live={c.status === 'live'} refCode={refCode} /></div>
          <p className={s.fine}>The full rules are inside the app. Results that need proof are checked by a human before they count.</p>
        </div>
      </div>
      {!only && (
        <nav className={s.names} aria-label="All challenges">
          {items.map((it, i) => (
            <a key={it.id} href={`/challenges/${it.id}`} aria-current={i === index ? 'true' : undefined}
              onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); fan.show(i); }}>
              <b>{it.title}</b>{it.days ? `${it.days} days` : it.category}
            </a>
          ))}
        </nav>
      )}
    </>
  );
}

/** Every challenge's words in the same spot, one showing, so nothing jumps as the fan turns. */
function Stack({ items, index, children }: { items: PublicChallenge[]; index: number; children: (c: PublicChallenge, on: boolean) => React.ReactNode }) {
  return <div className={s.stack}>{items.map((c, i) => <div key={c.id} aria-hidden={i !== index} data-on={i === index || undefined}>{children(c, i === index)}</div>)}</div>;
}

/** The last word in orange, as the page headlines are: "Iron Discipline / 21", "100 Push-Ups / a Day". */
function Title({ t, main }: { t: string; main: boolean }) {
  const [, head, tail] = t.trim().match(/^(.*?\S)\s+((?:an?|the)\s+\S+|\S+)$/i) ?? [null, t, null];
  const Tag = main ? 'h1' : 'div';
  return <Tag className={`${s.h1} ${t.length > 34 ? s.long : ''}`}><span>{head}</span>{tail && <> <b>{tail}</b></>}</Tag>;
}

/** The printed pack (or the uploaded cover), sized by the fan. */
function Pack({ c, front }: { c: PublicChallenge; front: boolean }) {
  const cover = c.cover;
  if (cover?.type === 'video' && (front || !cover.posterURL)) return <video src={cover.url} poster={cover.posterURL ?? undefined} muted autoPlay={front} loop playsInline preload="metadata" />;
  // eslint-disable-next-line @next/next/no-img-element
  if (cover) return <img data-cover src={cover.type === 'video' ? cover.posterURL! : cover.url} alt="" draggable={false} />;
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/ripz/${c.print.color}_blank_sm.webp`} alt="" draggable={false} />
      <span className={s.print}>{packLabel(c.print).map((l, i) => l && <span key={i} style={{ fontSize: `${Math.min(6.4, 86 / (l.length * 0.74)).toFixed(2)}cqw` }}>{l}</span>)}</span>
    </>
  );
}
