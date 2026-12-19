'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { CheckCircle, ClipboardList } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { strengthCall } from '@/lib/strength/client';

interface Mine { role: string; application: { status: 'pending' | 'approved' | 'rejected'; rejectionReason: string | null } | null }

/**
 * The application to join the coaching team. Needs an account, because
 * approval turns that account into a trainer. Shows where an application
 * stands once one has been sent.
 */
export function CoachWithUsClient() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [mine, setMine] = useState<Mine | null>(null);
  const [sending, setSending] = useState(false);
  const [f, setF] = useState({ experience: '', qualifications: '', specialties: '', why: '', link: '' });

  const load = () => strengthCall<Mine>('/api/coach/apply').then(setMine).catch(() => setMine({ role: 'user', application: null }));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once the sign-in is known
  useEffect(() => { if (user) load(); }, [user?.uid]);

  async function send() {
    setSending(true);
    try {
      await strengthCall('/api/coach/apply', { method: 'POST', body: JSON.stringify(f) });
      toast.success('Application sent');
      await load();
    } catch (e) { toast.error((e as Error).message || 'Could not send it'); }
    finally { setSending(false); }
  }

  const label = 'text-xs text-text-secondary mb-1 block';
  const area = 'w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50 resize-y';
  const staff = mine?.role === 'trainer' || mine?.role === 'admin';
  const status = mine?.application?.status;

  return (
    <div className="min-h-screen bg-background px-4 py-10">
      <div className="max-w-xl mx-auto space-y-5">
        <div className="text-center space-y-2">
          <div className="mx-auto w-14 h-14 rounded-2xl border border-accent/30 bg-accent/10 flex items-center justify-center"><ClipboardList className="w-6 h-6 text-accent" aria-hidden /></div>
          <h1 className="text-3xl font-black text-white">Coach with us</h1>
          <p className="text-sm text-text-secondary">Apply to join the Warfare Fitness coaching team. We read every application and reply in the app.</p>
        </div>

        {loading || (user && !mine) ? <div className="h-40 rounded-2xl bg-surface-elevated animate-pulse" />
          : !user ? (
            <Card className="p-5 space-y-3 text-center">
              <p className="text-sm text-text-secondary">You need a Warfare Fitness account to apply, because an approved application turns that account into a coach account.</p>
              <div className="flex gap-2">
                <div className="flex-1"><Button fullWidth onClick={() => router.push("/register")}>Create account</Button></div>
                <div className="flex-1"><Button fullWidth variant="secondary" onClick={() => router.push("/login")}>Sign in</Button></div>
              </div>
              <p className="text-[11px] text-text-tertiary">Come back to this page after signing in.</p>
            </Card>
          ) : staff || status === 'approved' ? (
            <div data-state="approved"><Card className="p-5 text-center space-y-3">
              <CheckCircle className="w-8 h-8 text-success mx-auto" aria-hidden />
              <p className="text-base font-bold text-white">You are on the coaching team</p>
              <Button fullWidth onClick={() => router.push("/coach")}>Open the Coach tab</Button>
            </Card></div>
          ) : status === 'pending' ? (
            <div data-state="pending"><Card className="p-5 text-center space-y-2">
              <p className="text-base font-bold text-white">Application received</p>
              <p className="text-sm text-text-secondary">It is with us for review. You will get a notification in the app when there is a decision.</p>
              <Button fullWidth variant="secondary" onClick={() => router.push("/dashboard")}>Back to the app</Button>
            </Card></div>
          ) : (
            <Card className="p-5 space-y-4">
              {status === 'rejected' && (
                <div className="rounded-xl border border-danger/25 bg-danger/10 px-3 py-2.5 text-xs text-text-secondary" data-state="rejected">
                  Your last application was not taken forward{mine?.application?.rejectionReason ? `: ${mine.application.rejectionReason}` : '.'} You can apply again below.
                </div>
              )}
              <div><label className={label}>Your coaching experience</label>
                <textarea className={area} rows={4} maxLength={1500} value={f.experience} onChange={(e) => setF((s) => ({ ...s, experience: e.target.value }))} placeholder="How long you have coached, where, and who you have worked with." /></div>
              <div><label className={label}>Qualifications</label>
                <textarea className={area} rows={2} maxLength={800} value={f.qualifications} onChange={(e) => setF((s) => ({ ...s, qualifications: e.target.value }))} placeholder='Certificates and courses, or "none yet".' /></div>
              <div><label className={label}>What you specialise in (optional)</label>
                <Input value={f.specialties} onChange={(e) => setF((s) => ({ ...s, specialties: e.target.value }))} placeholder="e.g. strength, fat loss, beginners" /></div>
              <div><label className={label}>Why you want to coach here</label>
                <textarea className={area} rows={4} maxLength={1500} value={f.why} onChange={(e) => setF((s) => ({ ...s, why: e.target.value }))} /></div>
              <div><label className={label}>A link to your work (optional)</label>
                <Input value={f.link} onChange={(e) => setF((s) => ({ ...s, link: e.target.value }))} placeholder="Instagram, website or LinkedIn" /></div>
              <Button fullWidth loading={sending} disabled={f.experience.trim().length < 20 || f.qualifications.trim().length < 3 || f.why.trim().length < 20} onClick={send}>Send application</Button>
              <p className="text-[11px] text-text-tertiary text-center">Each longer answer needs at least a sentence.</p>
            </Card>
          )}
      </div>
    </div>
  );
}
