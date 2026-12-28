'use client';

import { useCallback, useEffect, useState } from 'react';
import { getIdToken } from 'firebase/auth';
import toast from 'react-hot-toast';
import { CloudUpload } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

interface State { total: number; saved: number; bytes: number }

/** Copies the 3D exercise files into the Cloudflare bucket, and says how many are there. */
export function Demo3DBackup() {
  const { user } = useAuth();
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const call = useCallback(async (method: 'GET' | 'POST'): Promise<State> => {
    const res = await fetch('/api/admin/demo3d-backup', { method, headers: { Authorization: `Bearer ${await getIdToken(user!)}` } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not reach the bucket');
    return data;
  }, [user]);
  useEffect(() => { if (user) call('GET').then(setState).catch(() => {}); }, [user, call]);

  const copy = async () => {
    setBusy(true);
    try {
      let before = -1;
      for (;;) {
        const now = await call('POST'); setState(now);
        if (now.saved >= now.total) { toast.success('All 3D files are in the bucket'); break; }
        if (now.saved === before) throw new Error('The copy stopped moving. Try again.');
        before = now.saved;
      }
    } catch (e) { toast.error((e as Error).message, { duration: 8000 }); } finally { setBusy(false); }
  };

  const done = !!state && state.saved >= state.total;
  return (
    <Card className="p-4 space-y-3">
      <p className="text-sm font-bold text-white flex items-center gap-2"><CloudUpload className="w-4 h-4 text-accent" /> 3D exercises in Cloudflare</p>
      <p className="text-xs text-text-secondary leading-relaxed">A full copy of the 3D exercise files in your R2 bucket, in the folder demo3d. Run it again after new exercises are added: only new files are copied.</p>
      {state && <p className="text-sm text-white" role="status">{done ? 'All' : state.saved.toLocaleString()} {done ? state.total.toLocaleString() : `of ${state.total.toLocaleString()}`} files saved ({Math.round(state.bytes / 1_048_576)} MB)</p>}
      <Button size="sm" onClick={copy} disabled={busy || done}>{busy ? 'Copying. Keep this page open' : done ? 'Copied' : 'Copy to Cloudflare'}</Button>
    </Card>
  );
}
