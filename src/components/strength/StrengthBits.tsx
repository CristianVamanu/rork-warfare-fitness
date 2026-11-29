'use client';

import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { BadgeCheck, UserMinus } from 'lucide-react';
import { badgeSrc, flagEmoji, getBoard, getFriends, friendAction, type BoardPage, type StrengthMe } from '@/lib/strength/client';
import type { StrengthConfig } from '@/lib/strength/engine';

/** The rendered 3D badge for a rank index. Decorative when a label sits next to it. */
export function RankBadge({ rank, size = 64, name, className = '' }: { rank: number; size?: number; name?: string; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={badgeSrc(rank, size <= 104)} width={size} height={size} alt={name ? `${name} badge` : ''} aria-hidden={name ? undefined : true} className={`select-none ${className}`} style={{ width: size, height: size }} draggable={false} loading="lazy" />;
}

/** Progress within the current rank toward the next one. */
export function RankProgress({ score, cfg }: { score: number; cfg: StrengthConfig }) {
  let i = 0;
  cfg.ranks.forEach((r, k) => { if (score >= r.min) i = k; });
  const lo = cfg.ranks[i].min, hi = cfg.ranks[i + 1]?.min ?? 1000;
  const pct = Math.max(3, Math.min(100, ((score - lo) / Math.max(1, hi - lo)) * 100));
  return (
    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden" role="progressbar" aria-valuemin={lo} aria-valuemax={hi} aria-valuenow={score} aria-label="Progress to the next rank">
      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'linear-gradient(90deg,var(--accent-deep),var(--accent))' }} />
    </div>
  );
}

const SCOPES = [['all', 'Global'], ['friends', 'Friends'], ['country', 'My country'], ['sex', 'My category'], ['band', 'My bodyweight']] as const;

/** Shares the member's invite link. A friendship starts only when the other person accepts it. */
async function inviteFriend() {
  try {
    const { code } = await friendAction({ action: 'code' });
    const url = `${window.location.origin}/strength/friends?add=${code}`;
    if (navigator.share) { try { await navigator.share({ text: 'Compare strength ranks with me on Warfare Fitness.', url }); return; } catch (e) { if (e instanceof Error && e.name === 'AbortError') return; } }
    await navigator.clipboard.writeText(url); toast.success('Invite link copied');
  } catch (e) { toast.error((e as Error).message); }
}

/** A paged leaderboard for one lift (or "overall"). Loads 25 rows at a time. */
export function Leaderboard({ me, exercise, initialScope = 'all' }: { me: StrengthMe; exercise: string; initialScope?: (typeof SCOPES)[number][0] }) {
  const [scope, setScope] = useState<(typeof SCOPES)[number][0]>(initialScope);
  const [page, setPage] = useState<BoardPage | null>(null);
  const [rows, setRows] = useState<BoardPage['rows']>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [friendCount, setFriendCount] = useState(0);
  const p = me.profile;
  const missing = scope === 'country' ? !p.country : scope === 'sex' ? !p.sex : scope === 'band' ? !p.band : false;

  const load = useCallback(async (after?: string) => {
    if (missing) { setRows([]); setPage(null); return; }
    setBusy(true); setError('');
    try {
      if (scope === 'friends') {
        const f = await getFriends(exercise);
        const rated = f.rows.filter((r) => r.score !== null);
        setRows(rated.map((r, i) => ({ uid: r.uid, name: r.me ? 'You' : r.name, photo: r.photo, country: null, score: r.score!, e1rmKg: null, position: i + 1, rank: r.rank!, me: r.me, gain30: r.gain30 })));
        setPage({ rows: [], next: null, me: null }); setFriendCount(f.friendCount);
        setBusy(false); return;
      }
      const res = await getBoard({ exercise, country: scope === 'country' ? p.country ?? undefined : undefined, sex: scope === 'sex' ? p.sex ?? undefined : undefined, band: scope === 'band' ? p.band ?? undefined : undefined, after });
      setPage((old) => ({ ...res, me: after ? old?.me ?? null : res.me }));
      setRows((old) => (after ? [...old, ...res.rows] : res.rows));
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }, [exercise, scope, missing, p.country, p.sex, p.band]);
  useEffect(() => { void load(); }, [load]);

  const removeFriend = async (uid: string, name: string) => {
    if (!window.confirm(`Remove ${name} from your friends? You will stop seeing each other's ranks.`)) return;
    try { await friendAction({ action: 'remove', uid }); toast.success(`${name} removed`); void load(); }
    catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div>
      <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1" role="tablist" aria-label="Leaderboard scope">
        {SCOPES.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={scope === k} onClick={() => setScope(k)}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border ${scope === k ? 'bg-accent text-black border-accent' : 'border-white/10 text-text-secondary'}`}>{label}</button>
        ))}
      </div>
      {page?.me && <p className="text-xs text-text-secondary mt-2">You are <b className="text-white">#{page.me.position}</b> of {page.me.total}.</p>}
      {missing && <p className="text-sm text-text-secondary mt-3">{scope === 'country' ? 'Choose your country in the settings below to see this board.' : 'Add your sex and bodyweight to your profile to see this board.'}</p>}
      {error && <p className="text-sm text-danger mt-3">{error}</p>}
      {scope === 'friends' && (
        <div className="mt-2 flex items-center justify-between gap-3">
          <p className="text-xs text-text-secondary">{friendCount === 0 ? 'Invite a friend. When they accept, you see each other here.' : `${friendCount} ${friendCount === 1 ? 'friend' : 'friends'}. Friends see each other even off the public boards.`}</p>
          <button onClick={() => { void inviteFriend(); }} className="shrink-0 px-3 py-2 rounded-xl bg-accent text-black text-xs font-black">Invite</button>
        </div>
      )}
      {scope !== 'friends' && !missing && !busy && !error && rows.length === 0 && <p className="text-sm text-text-secondary mt-3">Nobody is on this board yet. Be the first: log a ranked set{p.public ? '' : ' and join the leaderboards below'}.</p>}
      <ol className="mt-2 divide-y divide-white/5">
        {rows.map((r) => (
          <li key={r.uid} className={`flex items-center gap-3 py-2.5 ${r.me ? 'bg-accent/10 -mx-2 px-2 rounded-xl' : ''}`}>
            <span className="w-7 text-right text-sm font-black text-text-secondary tabular-nums">{r.position}</span>
            {r.photo
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={r.photo} alt="" className="w-8 h-8 rounded-full object-cover" />
              : <span className="w-8 h-8 rounded-full bg-surface-elevated flex items-center justify-center text-xs font-bold text-text-secondary">{r.name.slice(0, 1).toUpperCase()}</span>}
            <span className="flex-1 min-w-0 text-sm font-semibold text-white truncate">{r.name} <span aria-hidden>{flagEmoji(r.country)}</span>
              {r.verified && <BadgeCheck className="inline w-4 h-4 text-accent ml-1 -mt-0.5" aria-label="Verified on the PR wall" />}
              {r.gain30 ? <span className="ml-1.5 text-[11px] font-bold text-success">+{r.gain30} in 30 days</span> : null}
            </span>
            <RankBadge rank={r.rank} size={28} />
            <span className="w-10 text-right text-sm font-black text-white tabular-nums">{r.score}</span>
            {scope === 'friends' && !r.me && (
              <button onClick={() => { void removeFriend(r.uid, r.name); }} aria-label={`Remove ${r.name} from friends`} className="p-1.5 -mr-1 text-text-tertiary hover:text-danger"><UserMinus className="w-4 h-4" /></button>
            )}
          </li>
        ))}
      </ol>
      {page?.next && <button onClick={() => load(page.next!)} disabled={busy} className="mt-3 w-full py-2.5 rounded-xl border border-white/10 text-sm font-bold text-white disabled:opacity-50">{busy ? 'Loading' : 'Show more'}</button>}
    </div>
  );
}
