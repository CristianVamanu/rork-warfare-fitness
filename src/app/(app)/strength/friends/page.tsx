'use client';
export const dynamic = 'force-dynamic';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import toast from 'react-hot-toast';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { friendAction } from '@/lib/strength/client';

/** Where a friend invite link lands. Friends themselves are a tab on the Ranks leaderboards. */
export default function FriendInvitePage() {
  const router = useRouter();
  const invite = useSearchParams().get('add');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!invite) router.replace('/strength'); }, [invite, router]);

  const accept = async () => {
    if (!invite) return;
    setBusy(true);
    try { const r = await friendAction({ action: 'add', code: invite }); toast.success(`You and ${r.name} are now friends`); router.replace('/strength'); }
    catch (e) { toast.error((e as Error).message); setBusy(false); }
  };

  return (
    <div className="min-h-screen pb-28">
      <Header title="Friend invite" showBack />
      <div className="px-4 py-5 max-w-2xl mx-auto">
        {invite && (
          <Card className="p-5 border-accent/40">
            <p className="text-base font-bold text-white">Compare strength ranks?</p>
            <p className="text-sm text-text-secondary mt-1">Accepting lets you and the person who sent this see each other&apos;s ratings and ranks, under Friends on the Ranks leaderboards. Either of you can undo it.</p>
            <div className="flex gap-2 mt-4"><Button loading={busy} onClick={accept}>Accept</Button><Button variant="ghost" onClick={() => router.replace('/strength')}>Not now</Button></div>
          </Card>
        )}
      </div>
    </div>
  );
}
