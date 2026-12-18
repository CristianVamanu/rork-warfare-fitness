'use client';

import { useState } from 'react';
import { MessageCircle, Dumbbell, Utensils, Target } from 'lucide-react';
import toast from 'react-hot-toast';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useHeaderData } from '@/contexts/HeaderDataContext';
import { strengthCall } from '@/lib/strength/client';
import { CHAT_TARGET_KEY } from '@/components/chat/ChatDrawer';

interface Prog { id: string; name: string; weeks: number; daysPerWeek: number; ongoing: boolean; oneToOne: boolean; level: string }
type Open = null | 'program' | 'nutrition' | 'goal';

/**
 * The four things a coach does for one client: message them, set their
 * program, set their nutrition plan and set a goal. Each is checked on the
 * server against who the client is assigned to.
 */
export function ClientActions({ uid, name, onChanged }: { uid: string; name: string; onChanged: () => void }) {
  const { openChat } = useHeaderData();
  const [open, setOpen] = useState<Open>(null);
  const [busy, setBusy] = useState(false);
  const [programs, setPrograms] = useState<Prog[] | null>(null);
  const [pick, setPick] = useState('');
  const [n, setN] = useState({ calories: '', protein: '', carbs: '', fat: '', coachNotes: '' });
  const [g, setG] = useState({ title: '', targetValue: '', unit: '', targetDate: '' });

  async function message() {
    setBusy(true);
    try {
      const { conversationId } = await strengthCall<{ conversationId: string }>('/api/coach/conversation', { method: 'POST', body: JSON.stringify({ clientId: uid }) });
      try { sessionStorage.setItem(CHAT_TARGET_KEY, conversationId); } catch { /* the panel still opens on the list */ }
      openChat();
    } catch (e) { toast.error((e as Error).message || 'Could not open the chat'); }
    finally { setBusy(false); }
  }

  async function openPrograms() {
    setOpen('program');
    if (programs) return;
    try { setPrograms((await strengthCall<{ programs: Prog[] }>('/api/coach/client')).programs); }
    catch (e) { toast.error((e as Error).message || 'Could not load programs'); setPrograms([]); }
  }

  async function act(action: string, payload: Record<string, unknown>, done: string) {
    setBusy(true);
    try {
      await strengthCall('/api/coach/client', { method: 'POST', body: JSON.stringify({ clientId: uid, action, ...payload }) });
      toast.success(done);
      setOpen(null);
      onChanged();
    } catch (e) { toast.error((e as Error).message || 'That did not save'); }
    finally { setBusy(false); }
  }

  const tile = 'flex flex-col items-center justify-center gap-1.5 h-[68px] rounded-2xl ws-chip-off text-[11px] font-bold transition-colors disabled:opacity-50';
  const label = 'text-xs text-text-secondary mb-1 block';

  return (
    <>
      <div className="grid grid-cols-4 gap-2 px-4 pb-4" data-testid="client-actions">
        <button type="button" className={tile} onClick={message} disabled={busy}><MessageCircle className="w-4 h-4 text-accent" aria-hidden />Message</button>
        <button type="button" className={tile} onClick={openPrograms}><Dumbbell className="w-4 h-4 text-accent" aria-hidden />Program</button>
        <button type="button" className={tile} onClick={() => setOpen('nutrition')}><Utensils className="w-4 h-4 text-accent" aria-hidden />Nutrition</button>
        <button type="button" className={tile} onClick={() => setOpen('goal')}><Target className="w-4 h-4 text-accent" aria-hidden />Goal</button>
      </div>

      <Modal open={open === 'program'} onClose={() => setOpen(null)} title={`Program for ${name}`}>
        <div className="space-y-3">
          <p className="text-xs text-text-secondary">They move onto the program you pick and are told. Their place in the program they are leaving is kept.</p>
          {!programs ? <div className="h-24 rounded-2xl bg-surface-elevated animate-pulse" />
            : programs.length === 0 ? <p className="text-sm text-text-secondary">No programs yet. The admin builds them in Admin, Programs.</p>
            : (
              <div className="max-h-[46vh] overflow-y-auto space-y-2 pr-1">
                {programs.map((p) => (
                  <button key={p.id} type="button" aria-pressed={pick === p.id} onClick={() => setPick(p.id)}
                    className={`w-full text-left px-4 py-3 rounded-2xl transition-all ${pick === p.id ? 'ws-chip-on' : 'ws-chip-off'}`}>
                    <span className="block text-sm font-bold">{p.name}</span>
                    <span className="block text-[11px] opacity-80">{p.oneToOne ? '1:1 program · ' : ''}{p.ongoing ? 'Ongoing' : `${p.weeks} weeks`} · {p.daysPerWeek} days a week</span>
                  </button>
                ))}
              </div>
            )}
          <Button fullWidth disabled={!pick} loading={busy} onClick={() => act('program', { programId: pick }, 'Program set')}>Set program</Button>
        </div>
      </Modal>

      <Modal open={open === 'nutrition'} onClose={() => setOpen(null)} title={`Nutrition plan for ${name}`}>
        <div className="space-y-3">
          <p className="text-xs text-text-secondary">These become their daily targets in the app, and they are told.</p>
          <div className="grid grid-cols-2 gap-3">
            {([['calories', 'Calories (kcal)'], ['protein', 'Protein (g)'], ['carbs', 'Carbs (g)'], ['fat', 'Fat (g)']] as const).map(([k, l]) => (
              <div key={k}><label className={label}>{l}</label><Input inputMode="numeric" value={n[k]} onChange={(e) => setN((s) => ({ ...s, [k]: e.target.value }))} /></div>
            ))}
          </div>
          <div><label className={label}>Notes for them (optional)</label>
            <textarea value={n.coachNotes} onChange={(e) => setN((s) => ({ ...s, coachNotes: e.target.value }))} rows={3} maxLength={1000}
              className="w-full bg-surface border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-text-tertiary focus:outline-none focus:border-accent/50 resize-y" /></div>
          <Button fullWidth loading={busy} disabled={!n.calories || !n.protein || !n.carbs || !n.fat} onClick={() => act('nutrition', n, 'Nutrition plan set')}>Set nutrition plan</Button>
        </div>
      </Modal>

      <Modal open={open === 'goal'} onClose={() => setOpen(null)} title={`Goal for ${name}`}>
        <div className="space-y-3">
          <div><label className={label}>Goal</label><Input value={g.title} onChange={(e) => setG((s) => ({ ...s, title: e.target.value }))} placeholder="e.g. Squat 100 kg for 5" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={label}>Target number (optional)</label><Input inputMode="decimal" value={g.targetValue} onChange={(e) => setG((s) => ({ ...s, targetValue: e.target.value }))} /></div>
            <div><label className={label}>Unit (optional)</label><Input value={g.unit} onChange={(e) => setG((s) => ({ ...s, unit: e.target.value }))} placeholder="kg, reps, workouts" /></div>
          </div>
          <div><label className={label}>By when (optional)</label><Input type="date" value={g.targetDate} onChange={(e) => setG((s) => ({ ...s, targetDate: e.target.value }))} /></div>
          <Button fullWidth loading={busy} disabled={g.title.trim().length < 3} onClick={() => act('goal', g, 'Goal set')}>Set goal</Button>
        </div>
      </Modal>
    </>
  );
}
