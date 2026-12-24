import Link from 'next/link';
import { PrintedPack } from '@/components/challenges/PrintedPack';
import { PACK_COLORS } from '@/lib/challengePack';
import type { PublicChallenge } from '@/lib/challengesPublic';
import s from './slash.module.css';

/** What a visitor is told about a challenge. The counts wait until there is someone to count. */
export function ChallengeMeta({ c }: { c: PublicChallenge }) {
  const left = c.status === 'live' && c.endsAt ? Math.ceil((new Date(c.endsAt).getTime() - Date.now()) / 86400000) : -1;
  return (
    <span className={s.meta}>
      {c.days ? <b>{c.days} days</b> : c.category && <b>{c.category}</b>}
      {left >= 0 && <span>{left === 0 ? 'Ends today' : `${left} days left`}</span>}
      {c.entryCount > 0 && <span>{c.entryCount} entered</span>}
      {c.verifiedCount > 0 && <span>{c.verifiedCount} finished</span>}
    </span>
  );
}

export function ChallengeCard({ c, lead }: { c: PublicChallenge; lead?: boolean }) {
  const cover = c.cover ? (c.cover.type === 'video' ? c.cover.posterURL : c.cover.url) : null;
  return (
    <li className={lead ? s.lead : undefined}>
      <Link href={`/challenges/${c.id}`} className={s.card} style={{ '--c': PACK_COLORS[c.print.color][1] } as React.CSSProperties}>
        <span className={s.art}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {cover ? <img data-cover src={cover} alt="" loading="lazy" /> : <PrintedPack print={c.print} w={190} sheen={false} />}
        </span>
        <h2 className={s.h3}>{c.title}</h2>
        <p>{c.brief}</p>
        <ChallengeMeta c={c} />
      </Link>
    </li>
  );
}
