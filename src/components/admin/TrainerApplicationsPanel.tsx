'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { strengthCall } from '@/lib/strength/client';

interface App { id: string; userName: string; userEmail: string; experience: string; qualifications: string; specialties: string; why: string; link: string | null; status: string; rejectionReason: string | null; createdAt: number }

/**
 * Applications to join the coaching team (from /coach-with-us). Approving
 * makes the account a trainer; the applicant is notified either way.
 */
export function TrainerApplicationsPanel() {
  const [apps, setApps] = useState<App[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  const load = () => strengthCall<{ applications: App[] }>('/api/admin/trainer-applications').then((r) => setApps(r.applications)).catch(() => setApps([]));
  useEffect(() => { load(); }, []);

  async function decide(id: string, decision: 'approve' | 'reject') {
    setBusy(id);
    try {
      await strengthCall('/api/admin/trainer-applications', { method: 'POST', body: JSON.stringify({ id, decision, ...(decision === 'reject' ? { reason } : {}) }) });
      toast.success(decision === 'approve' ? 'Approved. They are now a trainer.' : 'Application declined');
      setRejecting(null); setReason('');
      await load();
    } catch (e) { toast.error((e as Error).message || 'That did not save'); }
    finally { setBusy(null); }
  }

  const pending = apps?.filter((a) => a.status === 'pending') ?? [];
  const decided = apps?.filter((a) => a.status !== 'pending') ?? [];

  return (
    <div data-testid="trainer-applications">
    <Card className="p-4 lg:p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-white">Coach applications</h3>
        <span className="text-[11px] text-text-tertiary">from warfarefitness.com/coach-with-us</span>
      </div>
      {!apps ? <div className="h-16 rounded-xl bg-surface-elevated animate-pulse" />
        : apps.length === 0 ? <p className="text-xs text-text-secondary">Nobody has applied to coach yet. Share the link above with coaches you want on the team.</p>
        : (
          <div className="space-y-3">
            {pending.map((a) => (
              <div key={a.id} className="rounded-2xl border border-white/10 bg-surface p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><p className="text-sm font-bold text-white truncate">{a.userName}</p><p className="text-xs text-text-secondary truncate">{a.userEmail}</p></div>
                  <Badge variant="accent">Pending</Badge>
                </div>
                {([['Experience', a.experience], ['Qualifications', a.qualifications], ['Specialises in', a.specialties], ['Why here', a.why]] as const).filter(([, v]) => v).map(([k, v]) => (
                  <div key={k}><p className="text-[10px] font-bold uppercase tracking-wide text-text-tertiary">{k}</p><p className="text-xs text-text-secondary whitespace-pre-line">{v}</p></div>
                ))}
                {a.link && <a href={a.link} target="_blank" rel="noopener noreferrer nofollow" className="text-xs text-accent underline break-all">{a.link}</a>}
                {rejecting === a.id ? (
                  <div className="space-y-2">
                    <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason, shown to them (optional)" />
                    <div className="flex gap-2">
                      <Button size="sm" variant="ghost" fullWidth onClick={() => { setRejecting(null); setReason(''); }}>Cancel</Button>
                      <Button size="sm" fullWidth loading={busy === a.id} onClick={() => decide(a.id, 'reject')}>Confirm decline</Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <Button size="sm" variant="ghost" fullWidth onClick={() => setRejecting(a.id)}>Decline</Button>
                    <Button size="sm" fullWidth loading={busy === a.id} onClick={() => decide(a.id, 'approve')}>Approve as trainer</Button>
                  </div>
                )}
              </div>
            ))}
            {decided.length > 0 && (
              <div className="space-y-1.5">
                {decided.map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-2 text-xs px-1">
                    <span className="text-text-secondary truncate">{a.userName} · {a.userEmail}</span>
                    <Badge variant={a.status === 'approved' ? 'accent' : 'muted'}>{a.status === 'approved' ? 'Approved' : 'Declined'}</Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
    </Card>
    </div>
  );
}
