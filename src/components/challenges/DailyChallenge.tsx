'use client';

/**
 * A daily challenge, played: "Day 12 of 75", the days, and today's pack.
 *
 * Each day there is a pack. Slashing it opens it and shows what today
 * asks for; a separate "Mark done" button logs the day once the work is
 * done, so a slash can never complete a day by accident. Slashing the
 * challenge's own pack to start already opens day 1, so nobody slashes
 * twice in a row. An opened pack stays open if the screen is left and
 * come back to. A day marked by mistake can be undone until midnight. A
 * finished day (and the finished challenge) can be posted to the channel.
 */
import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Check, Flame, RotateCcw, Trophy, Send } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useLocalDate } from '@/hooks/useLocalDate';
import { dailyView, tasksOf, tasksForDay, taskTarget, taskRange, formatTarget, passesFor, totalDays, hasLevels, isDailyLevel, DAILY_LEVELS, type DailyLevel } from '@/lib/challengeDaily';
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
  // Levels: chosen before the first day, fixed for the run. Beginner by default,
  // so nobody's first day is a wall.
  const levels = hasLevels(challenge);
  const level: DailyLevel = levels && isDailyLevel(entry?.daily?.level) ? entry!.daily!.level! : 'advanced';
  const [pick, setPick] = useState<DailyLevel>('beginner');
  const [open, setOpen] = useState<ChallengeTask | null>(null);
  // Which of today's packs are open (slashed), remembered on this device for the day.
  const openKey = `wf.ch.open.${challenge.id}.${entry?.daily?.startedOn ?? ''}.${view.day}`;
  const [opened, setOpened] = useState<string[]>([]);
  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(openKey) ?? '[]'); setOpened(Array.isArray(v) ? v : []); } catch { setOpened([]); }
  }, [openKey]);
  const markOpened = (id: string) => setOpened((cur) => {
    const next = cur.includes(id) ? cur : [...cur, id];
    try { localStorage.setItem(openKey, JSON.stringify(next)); } catch { /* private mode */ }
    return next;
  });
  const [sharing, setSharing] = useState(false);
  const sharedKey = view.state === 'complete' ? 'done' : String(view.day);
  const alreadyShared = !!entry?.sharedDays?.includes(sharedKey);

  const run = async (action: 'start' | 'restart') => {
    setBusy(true);
    try {
      await dailyChallengeAction(challenge.id, action, undefined, levels ? pick : undefined);
      // The pack just slashed was day 1's: it is already open.
      try { localStorage.setItem(`wf.ch.open.${challenge.id}.${today}.1`, JSON.stringify(tasksForDay(challenge, 1).map((t) => t.id))); } catch { /* private mode */ }
      toast.success(action === 'start' ? 'Day 1. Go.' : 'Back to day 1. Go.');
    }
    catch (e) { toast.error((e as Error).message || 'Could not start'); }
    finally { setBusy(false); }
  };
  const markDone = async (t: ChallengeTask) => {
    setBusy(true);
    try {
      const target = taskTarget(t, view.day, total, `${uid}|${challenge.id}`, level);
      const res = await dailyChallengeAction(challenge.id, 'task', { taskId: t.id, amount: target ?? 1 });
      setOpen(null);
      if (res.finished) toast.success(`Challenge complete. +${res.xp} XP`);
    } catch (e) { toast.error((e as Error).message || 'Could not save'); }
    finally { setBusy(false); }
  };

  // "Today: 30–40 reps" for a one-pack challenge, like the Ripz header.
  const r1 = tasks.length === 1 ? taskRange(tasks[0], view.day, total, level) : null;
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

  const undo = async () => {
    setBusy(true);
    try { await dailyChallengeAction(challenge.id, 'undo'); toast('Day reopened'); }
    catch (e) { toast.error((e as Error).message || 'Could not undo'); }
    finally { setBusy(false); }
  };
  /** What was logged today, e.g. "55 reps · Squats". */
  const doneLine = (t: ChallengeTask) => {
    const n = entry?.daily?.log?.[String(view.day)]?.done?.[t.id];
    return t.unit === 'check' || n == null ? t.title : t.unit === 'seconds' ? `${formatTarget(t, n)} · ${t.title}` : `${n} ${UNIT_WORD[t.unit]} · ${t.title}`;
  };
  /** The open pack: today's task in full, and the button that logs it. */
  const card = (t: ChallengeTask) => (
    <div className="rounded-2xl border border-accent/50 bg-accent/[0.09] p-6" style={{ boxShadow: '0 0 60px rgb(var(--accent-rgb) / 0.22)' }}>
      {ask(t)}
      <Button fullWidth className="mt-5" onClick={() => markDone(t)} loading={busy}><Flame className="w-4 h-4" /> Mark day {view.day} done</Button>
      <p className="text-center text-[11px] text-text-tertiary mt-2">Do it first, then mark it done.</p>
    </div>
  );
  const ask = (t: ChallengeTask) => {
    const target = taskTarget(t, view.day, total, `${uid}|${challenge.id}`, level);
    return (
      <div className="text-center">
        <p className="wf-readout text-[10px] font-bold text-accent">Today · day {view.day} of {total}</p>
        {target != null ? (
          <>
            <p className="text-6xl font-black italic text-white tabular-nums leading-none mt-2">{t.unit === 'seconds' ? formatTarget(t, target) : target}</p>
            <p className="text-lg font-black italic text-white uppercase mt-1">{t.unit === 'seconds' ? t.title : `${UNIT_WORD[t.unit]} · ${t.title}`}</p>
          </>
        ) : <p className="text-3xl font-black italic text-white uppercase leading-tight mt-2">{t.title}</p>}
      </div>
    );
  };

  // What the chosen level means in numbers, for the first numbered pack.
  const sample = every.find((t) => t.unit !== 'check' && Number(t.startMin) > 0);
  const span = (lv: DailyLevel) => {
    if (!sample) return '';
    const a = taskRange(sample, 1, total, lv)!, b = taskRange(sample, total, total, lv)!;
    const one = (r: { min: number; max: number }) => (r.min === r.max ? formatTarget(sample, r.min) : `${r.min}–${formatTarget(sample, r.max)}`);
    return a.min === b.min && a.max === b.max ? `${one(a)} a day` : `${one(a)} on day 1, ${one(b)} on day ${total}`;
  };
  const levelPicker = levels && (
    <div className="rounded-2xl border border-white/8 bg-surface p-3">
      <p className="text-xs font-bold text-white mb-2">Your level</p>
      <div role="radiogroup" aria-label="Your level" className="grid grid-cols-3 gap-2">
        {DAILY_LEVELS.map((l) => (
          <button key={l.id} type="button" role="radio" aria-checked={pick === l.id} onClick={() => setPick(l.id)}
            className={`h-10 rounded-full border text-sm font-semibold transition-colors ${pick === l.id ? 'border-accent bg-accent/10 text-white shadow-[0_0_16px_-4px_rgb(var(--accent-rgb)/.7)]' : 'border-white/12 text-text-secondary hover:text-white'}`}>
            {l.label}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-text-tertiary mt-2">{sample?.title}: {span(pick)}. The whole challenge uses this level.</p>
    </div>
  );

  if (every.length === 0) return <div className="rounded-2xl border border-white/10 p-4 text-sm text-text-secondary text-center">This challenge has no packs yet.</div>;

  return (
    <div>
      {view.state === 'none' && (
        <div className="space-y-4">
          <div className="flex justify-center pt-1"><RipPack print={print} w={190} label={live ? 'Start day 1' : 'Not open'} hint={live ? 'Slash the pack to start' : ''} busy={busy || !live} opened={false} onOpen={() => run('start')} /></div>
          {levelPicker}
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
          {levelPicker}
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
          {levels && <p className="text-[11px] text-text-tertiary mt-0.5 capitalize">{level} level</p>}
          <div className="mt-3"><DayGrid view={view} /></div>

          {view.doneToday ? (
            <div className="mt-5 space-y-3">
              <div className="rounded-2xl border border-accent/50 bg-accent/[0.09] p-6 text-center ripz-card-in" style={{ boxShadow: '0 0 60px rgb(var(--accent-rgb) / 0.22)' }}>
                <div className="w-16 h-16 rounded-full bg-accent flex items-center justify-center mx-auto"><Check className="w-9 h-9 text-black" strokeWidth={3} /></div>
                <p className="wf-readout text-[10px] font-bold text-accent mt-4">Day {view.day} complete</p>
                {tasks.filter((t) => view.doneTasks.includes(t.id)).map((t) => (
                  <p key={t.id} className="text-xl font-black italic text-white uppercase mt-1">{doneLine(t)}</p>
                ))}
                <p className="text-sm text-text-secondary mt-3">{view.day < total ? `Day ${view.day + 1} opens tomorrow.` : 'That was the last one.'}</p>
                {view.day < total && <button type="button" onClick={undo} disabled={busy} className="text-[11px] text-text-tertiary underline mt-3 disabled:opacity-50">Marked it by mistake? Undo</button>}
              </div>
              {!alreadyShared && <Button fullWidth onClick={() => setSharing(true)}><Send className="w-4 h-4" /> Post day {view.day} to the community</Button>}
            </div>
          ) : tasks.length === 1 ? (
            /* One pack today: slash it open to see the day, then mark it done. */
            <div className="mt-6">
              {!opened.includes(tasks[0].id) && <p className="text-center wf-readout text-[10px] font-bold text-accent mb-1">Today&apos;s pack · day {view.day} of {total}</p>}
              <div className="flex justify-center">
                <div className={opened.includes(tasks[0].id) ? 'w-full' : ''}>
                  <RipPack print={taskPrint(tasks[0], view.day, total)} w={170} opened={opened.includes(tasks[0].id)} label="Open today's pack" hint="Slash the pack to open it" onOpen={() => markOpened(tasks[0].id)}>
                    {card(tasks[0])}
                  </RipPack>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-4">
              <ChallengeWheel
                items={items}
                onPick={(it) => { const t = tasks.find((x) => x.id === it.key); if (t && !it.done) setOpen(t); }}
                pickLabel={(it) => (it.done ? `${it.label}: done` : `Choose ${it.label}`)}
                spinLabel={all ? null : 'Spin for a random pack'}
                hint={all ? 'Swipe through today’s packs · slash each one open' : 'Swipe to choose · or spin and let luck decide'}
              />
            </div>
          )}
        </>
      )}

      <Modal open={!!open} onClose={() => { if (!busy) setOpen(null); }} title={open?.title ?? ''}>
        {open && (
          <div className="py-2 flex justify-center">
            <div className={opened.includes(open.id) ? 'w-full' : ''}>
              <RipPack print={taskPrint(open, view.day, total)} w={160} opened={opened.includes(open.id)} label="Open the pack" hint="Slash the pack to open it" onOpen={() => markOpened(open.id)}>
                {card(open)}
              </RipPack>
            </div>
          </div>
        )}
      </Modal>

      <ShareToChannel open={sharing} onClose={() => setSharing(false)} print={print} title={challenge.title}
        line={view.state === 'complete' ? `All ${total} days done` : `Day ${view.day} of ${total}`}
        onShare={(input) => shareChallengeDay(challenge.id, input)} />
    </div>
  );
}
