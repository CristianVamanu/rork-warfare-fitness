'use client';

/**
 * A daily challenge, played: "Day 12 of 75", the day grid, and today's
 * packs on the wheel. Pick a pack, rip it open, do what it says, mark it
 * done. In an every-pack challenge the day counts when all of them are
 * done; in a pick-one challenge the first pack does it. A finished day
 * (and the finished challenge) can be posted to the community channel.
 */
import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Check, Flame, RotateCcw, Trophy, Send } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useLocalDate } from '@/hooks/useLocalDate';
import { dailyView, tasksOf, tasksForDay, taskTarget, taskRange, formatTarget, passesFor, totalDays } from '@/lib/challengeDaily';
import { packPrint, type PackPrint } from '@/lib/challengePack';
import { dailyChallengeAction, shareChallengeDay } from '@/lib/challenges';
import { DEFAULT_CHALLENGE_XP, type Challenge, type ChallengeEntry, type ChallengeTask } from '@/types';
import { ChallengeWheel, type WheelItem } from './ChallengeWheel';
import { DayGrid } from './DayGrid';
import { RipPack } from './RipPack';
import { ShareToChannel } from './ShareToChannel';

const UNIT_WORD: Record<ChallengeTask['unit'], string> = { check: '', reps: 'reps', seconds: 'sec', minutes: 'min' };

function taskPrint(t: ChallengeTask, day: number, total: number): PackPrint {
  return { color: t.color, big: t.title.trim().slice(0, 26), mid: '', small: `Day ${day} of ${total}` };
}

export function DailyChallenge({ challenge, entry, uid, live }: { challenge: Challenge; entry: ChallengeEntry | null; uid: string; live: boolean }) {
  const today = useLocalDate();
  const view = useMemo(() => dailyView(challenge, entry?.daily, today), [challenge, entry?.daily, today]);
  const every = tasksOf(challenge);
  // Today's packs: in a rotating challenge, just the one whose turn it is.
  const tasks = tasksForDay(challenge, view.day);
  const rotate = challenge.taskMode === 'rotate';
  const total = totalDays(challenge), passes = passesFor(challenge);
  const all = challenge.taskMode !== 'pick';
  const print = packPrint(challenge);
  const xp = challenge.xpReward ?? DEFAULT_CHALLENGE_XP;
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<ChallengeTask | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [sharing, setSharing] = useState(false);
  const sharedKey = view.state === 'complete' ? 'done' : String(view.day);
  const alreadyShared = !!entry?.sharedDays?.includes(sharedKey);

  const run = async (action: 'start' | 'restart') => {
    setBusy(true);
    try { await dailyChallengeAction(challenge.id, action); toast.success(action === 'start' ? 'Day 1. Go.' : 'Back to day 1. Go.'); }
    catch (e) { toast.error((e as Error).message || 'Could not start'); }
    finally { setBusy(false); }
  };
  const markDone = async (t: ChallengeTask) => {
    setBusy(true);
    try {
      const target = taskTarget(t, view.day, total, `${uid}|${challenge.id}`);
      const res = await dailyChallengeAction(challenge.id, 'task', { taskId: t.id, amount: target ?? 1 });
      setOpen(null); setRevealed(false);
      if (res.finished) toast.success(`Challenge complete. +${res.xp} XP`);
    } catch (e) { toast.error((e as Error).message || 'Could not save'); }
    finally { setBusy(false); }
  };

  // "Today: 30–40 reps" for a one-pack challenge, like the Ripz header.
  const r1 = tasks.length === 1 ? taskRange(tasks[0], view.day, total) : null;
  const todayLine = r1
    ? `Today: ${r1.min === r1.max ? formatTarget(tasks[0], r1.min) : `${r1.min}–${formatTarget(tasks[0], r1.max)}`}`
    : all && tasks.length > 1 ? `Today: ${view.doneTasks.length} of ${tasks.length} packs done` : `Today: pick 1 of ${tasks.length} packs`;
  const items: WheelItem[] = tasks.map((t) => ({ key: t.id, label: t.title, done: view.doneTasks.includes(t.id), print: taskPrint(t, view.day, total) }));
  const rules = (
    <ul className="text-sm text-text-secondary mt-2 space-y-1.5">
      <li>{total} days in a row, starting the day you begin.</li>
      <li>{every.length === 1 ? `One pack a day: ${every[0].title}.` : rotate ? `One pack a day, a different one each day: ${every.map((t) => t.title).join(', ')}.` : all ? `${every.length} packs a day. The day counts when every one is done.` : `${every.length} packs to choose from. Do any one each day.`}</li>
      <li>{passes === 0 ? 'No rest passes. Miss a day and you start again from day 1.' : `${passes} rest ${passes === 1 ? 'pass' : 'passes'}. Miss more than that and you start again from day 1.`}</li>
      <li>Finish all {total} days for +{xp} XP and the badge.</li>
    </ul>
  );

  if (every.length === 0) return <div className="rounded-2xl border border-white/10 p-4 text-sm text-text-secondary text-center">This challenge has no packs yet.</div>;

  return (
    <div>
      {view.state === 'none' && (
        <div className="space-y-4">
          <div className="flex justify-center pt-1"><RipPack print={print} w={190} label={live ? 'Rip it open: start day 1' : 'Not open'} busy={busy || !live} opened={false} onOpen={() => run('start')} /></div>
          <div className="rounded-2xl border border-accent/30 bg-accent/[0.07] p-4">
            <h2 className="text-xl font-black text-white">{total} days. {every.length === 1 || rotate || !all ? 'One pack a day.' : `${every.length} packs a day.`}</h2>
            {rules}
          </div>
        </div>
      )}

      {view.state === 'failed' && (
        <div className="space-y-3">
          <div className="rounded-2xl border border-red-500/30 bg-red-500/[0.06] p-5 text-center">
            <p className="wf-readout text-[10px] font-bold text-red-400">Run over</p>
            <h2 className="text-2xl font-black text-white mt-2">{view.missed} {view.missed === 1 ? 'day' : 'days'} missed</h2>
            <p className="text-sm text-text-secondary mt-2">You got {view.doneCount} {view.doneCount === 1 ? 'day' : 'days'} in. That work still counts. Day 1 is waiting when you are.</p>
          </div>
          <DayGrid view={view} />
          <Button fullWidth onClick={() => run('restart')} loading={busy} disabled={!live}><RotateCcw className="w-4 h-4" /> Start again from day 1</Button>
        </div>
      )}

      {view.state === 'complete' && (
        <div className="space-y-3">
          <div className="rounded-2xl border border-accent/50 bg-accent/[0.09] p-6 text-center ripz-card-in" style={{ boxShadow: '0 0 60px rgb(var(--accent-rgb) / 0.25)' }}>
            <Trophy className="w-12 h-12 text-accent mx-auto" />
            <p className="wf-readout text-[10px] font-bold text-accent mt-3">{challenge.title}</p>
            <h2 className="text-3xl font-black text-white mt-1">Complete.</h2>
            <p className="text-5xl font-black text-white tabular-nums mt-4">{view.doneCount}</p>
            <p className="text-sm text-text-secondary">days done of {total}</p>
          </div>
          <DayGrid view={view} />
          {!alreadyShared && <Button fullWidth onClick={() => setSharing(true)}><Send className="w-4 h-4" /> Post it to the community</Button>}
        </div>
      )}

      {view.state === 'active' && (
        <>
          <div className="flex items-end justify-between">
            <div>
              <p className="text-4xl font-black text-white leading-none">Day {view.day}<span className="text-lg text-text-tertiary font-bold"> of {total}</span></p>
              <p className="text-xs text-text-secondary mt-1">{todayLine} · {view.doneCount} {view.doneCount === 1 ? 'day' : 'days'} done so far</p>
            </div>
            <p className="text-xs text-text-tertiary text-right">{passes === 0 ? 'No rest passes' : `${view.passesLeft} rest ${view.passesLeft === 1 ? 'pass' : 'passes'} left`}</p>
          </div>
          <div className="mt-3"><DayGrid view={view} /></div>

          {view.doneToday ? (
            <div className="mt-5 space-y-3">
              <div className="rounded-2xl border border-accent/50 bg-accent/[0.09] p-6 text-center ripz-card-in" style={{ boxShadow: '0 0 60px rgb(var(--accent-rgb) / 0.22)' }}>
                <div className="w-16 h-16 rounded-full bg-accent flex items-center justify-center mx-auto"><Check className="w-9 h-9 text-black" strokeWidth={3} /></div>
                <p className="wf-readout text-[10px] font-bold text-accent mt-4">Day {view.day} complete</p>
                <p className="text-sm text-text-secondary mt-2">{view.day < total ? `Day ${view.day + 1} opens tomorrow.` : 'That was the last one.'}</p>
              </div>
              {!alreadyShared && <Button fullWidth onClick={() => setSharing(true)}><Send className="w-4 h-4" /> Post day {view.day} to the community</Button>}
            </div>
          ) : (
            <div className="mt-4">
              <ChallengeWheel
                items={items}
                onPick={(it) => { const t = tasks.find((x) => x.id === it.key); if (t && !it.done) { setRevealed(false); setOpen(t); } }}
                pickLabel={(it) => (it.done ? `${it.label}: done` : `Open ${it.label}`)}
                spinLabel={all ? null : 'Spin for a random pack'}
                hint={all ? 'Swipe through today’s packs · rip each one open' : 'Swipe to choose · or spin and let luck decide'}
              />
            </div>
          )}
        </>
      )}

      <Modal open={!!open} onClose={() => { if (!busy) { setOpen(null); setRevealed(false); } }} title={open?.title ?? ''}>
        {open && (() => {
          const target = taskTarget(open, view.day, total, `${uid}|${challenge.id}`);
          return (
            <div className="py-2">
              <RipPack print={taskPrint(open, view.day, total)} w={180} opened={revealed} onOpen={() => setRevealed(true)}>
                <div className="rounded-2xl border border-accent/50 bg-accent/[0.09] p-6 text-center" style={{ boxShadow: '0 0 60px rgb(var(--accent-rgb) / 0.22)' }}>
                  <p className="wf-readout text-[10px] font-bold text-accent">Day {view.day} of {total}</p>
                  {target != null ? (
                    <>
                      <p className="text-6xl font-black text-white tabular-nums mt-2 leading-none">{open.unit === 'seconds' ? formatTarget(open, target) : target}</p>
                      <p className="text-lg font-black text-white uppercase mt-1">{open.unit === 'seconds' ? open.title : `${UNIT_WORD[open.unit]} · ${open.title}`}</p>
                    </>
                  ) : <p className="text-3xl font-black text-white mt-2 leading-tight">{open.title}</p>}
                  <Button fullWidth className="mt-5" onClick={() => markDone(open)} loading={busy}><Flame className="w-4 h-4" /> Done</Button>
                  <p className="text-[11px] text-text-tertiary mt-2">Do it first. Then mark it done.</p>
                </div>
              </RipPack>
            </div>
          );
        })()}
      </Modal>

      <ShareToChannel open={sharing} onClose={() => setSharing(false)} print={print} title={challenge.title}
        line={view.state === 'complete' ? `All ${total} days done` : `Day ${view.day} of ${total}`}
        onShare={(input) => shareChallengeDay(challenge.id, input)} />
    </div>
  );
}
