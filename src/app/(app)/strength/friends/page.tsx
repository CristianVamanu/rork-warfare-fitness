'use client';
export const dynamic = 'force-dynamic';

import { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import toast from 'react-hot-toast';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { getStrengthMe, getFriends, friendAction, type StrengthMe, type FriendRow } from '@/lib/strength/client';
import { RankBadge } from '@/components/strength/StrengthBits';

export default function StrengthFriendsPage() {
  const router = useRouter();
  const invite = useSearchParams().get('add');
  const [me, setMe] = useState<StrengthMe | null>(null);
  const [lift, setLift] = useState('overall');
  const [rows, setRows] = useState<FriendRow[] | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(() => { setRows(null); getFriends(lift).then((r) => setRows(r.rows)).catch((e) => setError((e as Error).message)); }, [lift]);
  useEffect(() => { getStrengthMe().then(setMe).catch((e) => setError((e as Error).message)); }, []);
  useEffect(load, [load]);

  const share = async () => {
    setBusy('share');
    try {
      const { code } = await friendAction({ action: 'code' });
      const url = `${window.location.origin}/strength/friends?add=${code}`;
      const text = 'Who is stronger? Compare strength ranks with me on Warfare Fitness.';
      if (navigator.share) { try { await navigator.share({ text, url }); return; } catch (e) { if (e instanceof Error && e.name === 'AbortError') return; } }
      await navigator.clipboard.writeText(url); toast.success('Invite link copied');
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(''); }
  };
  const accept = async () => {
    if (!invite) return;
    setBusy('accept');
    try { const r = await friendAction({ action: 'add', code: invite }); toast.success(`You and ${r.name} are now friends`); router.replace('/strength/friends'); load(); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(''); }
  };
  const remove = async (f: FriendRow) => {
    if (!window.confirm(`Remove ${f.name}? Neither of you will see the other's ratings here.`)) return;
    try { await friendAction({ action: 'remove', uid: f.uid }); load(); } catch (e) { toast.error((e as Error).message); }
  };

  const mine = rows?.find((r) => r.me);
  const lifts = me ? Object.values(me.config.exercises).filter((m) => m.enabled) : [];

  return (
    <div className="min-h-screen pb-28">
      <Header title="Friends" showBack />
      <div className="px-4 py-5 space-y-4 max-w-3xl mx-auto">
        {invite && (
          <Card className="p-4 border-accent/40">
            <p className="text-sm font-bold text-white">Friend invite</p>
            <p className="text-sm text-text-secondary mt-1">Accepting lets you and the person who sent this see each other&apos;s strength ratings and ranks. Either of you can undo it.</p>
            <div className="flex gap-2 mt-3"><Button size="sm" loading={busy === 'accept'} onClick={accept}>Accept</Button><Button size="sm" variant="ghost" onClick={() => router.replace('/strength/friends')}>Not now</Button></div>
          </Card>
        )}
        <Card className="p-4">
          <p className="text-sm font-bold text-white">Who has the strongest {lift === 'overall' ? 'all-round strength' : lifts.find((l) => l.id === lift)?.name.toLowerCase()}?</p>
          <p className="text-xs text-text-secondary mt-1">Ratings already account for sex and bodyweight, so you can compare with anyone.</p>
          <label className="block text-xs text-text-secondary mt-3">Compare on
            <select value={lift} onChange={(e) => setLift(e.target.value)} className="mt-1 w-full rounded-xl bg-surface-elevated border border-white/10 px-3 py-2.5 text-sm text-white">
              <option value="overall">Overall strength</option>
              {lifts.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
          <Button className="mt-3" size="sm" loading={busy === 'share'} onClick={share}>Invite a friend</Button>
        </Card>

        {error && <p className="text-sm text-danger">{error}</p>}
        {!rows && !error && <div className="h-32 rounded-2xl bg-surface-elevated animate-pulse" />}
        {rows && rows.length <= 1 && <Card className="p-5 text-sm text-text-secondary">No friends yet. Send your invite link: when they accept, you both appear here.</Card>}
        {rows && rows.length > 1 && (
          <Card className="p-2">
            <ol>
              {rows.map((r, i) => {
                const diff = r.score !== null && mine?.score != null && !r.me ? r.score - mine.score : null;
                return (
                  <li key={r.uid} className={`flex items-center gap-3 px-2 py-2.5 rounded-xl ${r.me ? 'bg-accent/10' : ''}`}>
                    <span className="w-5 text-right text-sm font-black text-text-secondary tabular-nums">{r.score === null ? '' : i + 1}</span>
                    {r.rank !== null ? <RankBadge rank={r.rank} size={40} /> : <span className="w-10 h-10 rounded-full bg-surface-elevated" />}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-white truncate">{r.me ? 'You' : r.name}</p>
                      <p className="text-[11px] text-text-secondary">
                        {r.score === null ? 'Not rated in this lift yet' : <>{me?.config.ranks[r.rank!].name}{r.gain30 ? ` · up ${r.gain30} in 30 days` : ''}{diff !== null ? ` · ${diff > 0 ? `${diff} ahead of you` : diff < 0 ? `${-diff} behind you` : 'level with you'}` : ''}</>}
                      </p>
                    </div>
                    <span className="text-base font-black text-white tabular-nums">{r.score ?? ''}</span>
                    {!r.me && <button onClick={() => remove(r)} className="text-[11px] text-text-tertiary underline" aria-label={`Remove ${r.name}`}>Remove</button>}
                  </li>
                );
              })}
            </ol>
          </Card>
        )}
        <p className="text-[11px] text-text-tertiary">Everyone is rated on the same standards (version {me?.config.version ?? 1}), men against the men&apos;s standard and women against the women&apos;s.</p>
      </div>
    </div>
  );
}
