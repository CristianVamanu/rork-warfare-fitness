'use client';

/**
 * A daily challenge, played: "Day 12 of 75", the days, and today's pack.
 *
 * Each day there is a pack. Slashing it opens it and shows what today
 * asks for; the timer or a separate "Mark done" button logs the day once the work is
 * done, so a slash can never complete a day by accident. Slashing the
 * challenge's own pack to start already opens day 1, so nobody slashes
 * twice in a row. The open pack shows the exercise in 3D; one counted in
 * time has a timer that logs the day when it reaches zero. Finishing either
 * way is celebrated (DayParty). An opened pack stays open if the screen is left and
 * come back to. A day marked by mistake can be undone until midnight. A
 * finished day (and the finished challenge) can be posted to the channel.
 */
import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Check, Flame, RotateCcw, Trophy, Send, ArrowUp, LogOut, Play } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useLocalDate } from '@/hooks/useLocalDate';
import { dailyView, dayComplete, tasksOf, tasksForDay, taskTarget, taskRange, formatTarget, passesFor, totalDays, hasLevels, isDailyLevel, DAILY_LEVELS, levelUpOffer, levelUpDeadline, nextLevel, isTier, tierRank, LEVEL_TIER, TIER_LABEL, type DailyLevel } from '@/lib/challengeDaily';
import { packPrint, type PackPrint } from '@/lib/challengePack';
import { packDemo, timerSeconds } from '@/lib/challengeDemo';
import { primeBeep } from '@/lib/countdownBeep';
import { ExerciseDemo } from '@/components/workout/ExerciseDemo';
import { dailyChallengeAction, shareChallengeDay } from '@/lib/challenges';
import { DEFAULT_CHALLENGE_XP, type Challenge, type ChallengeEntry, type ChallengeTask } from '@/types';
import { ChallengeWheel, type WheelItem } from './ChallengeWheel';
import { DayGrid } from './DayGrid';
import { DayParty, type Party } from './DayParty';
import { PackTimer } from './PackTimer';
import { RipPack } from './RipPack';
import { ShareToChannel } from './ShareToChannel';
import { TierBadge } from './TierBadge';
import s from './play.module.css';

const UNIT_WORD: Record<ChallengeTask['unit'], string> = { check: '', reps: 'reps', seconds: 'sec', minutes: 'min' };

function taskPrint(t: ChallengeTask, day: number, total: number): PackPrint {
  return { color: t.color, big: t.title.trim().slice(0, 26), mid: '', small: `Day ${day} of ${total}` };
}

export function DailyChallenge({ challenge, entry, uid, live, sex }: { challenge: Challenge; entry: ChallengeEntry | null; uid: string; live: boolean; sex?: 'male' | 'female' }) {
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
  // Moving up: offered after a week at a level. Up only.
  const upTo = view.state === 'active' ? levelUpOffer(challenge, entry?.daily, view.day) : null;
  const [confirmUp, setConfirmUp] = useState(false);
  const earned = isTier(entry?.tier) ? entry!.tier! : null;
  // After a finish: the levels still above the badge already earned.
  const higher = levels ? DAILY_LEVELS.filter((l) => tierRank(LEVEL_TIER[l.id]) > tierRank(earned)) : [];
  const [open, setOpen] = useState<ChallengeTask | null>(null);
  const [timing, setTiming] = useState<{ task: ChallengeTask; seconds: number } | null>(null);
  const [party, setParty] = useState<Party | null>(null);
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
  // Restart from day 1, or leave, at any point in a run: the member's call,
  // as on the Ripz challenge. Both ask first.
  const [confirm, setConfirm] = useState<null | 'quit' | 'restart'>(null);
  const restartNow = async () => {
    setBusy(true);
    try {
      await dailyChallengeAction(challenge.id, 'restart', undefined, levels ? level : undefined);
      try { localStorage.setItem(`wf.ch.open.${challenge.id}.${today}.1`, JSON.stringify(tasksForDay(challenge, 1).map((t) => t.id))); } catch { /* private mode */ }
      setConfirm(null); toast.success('Back to day 1. Go.');
    } catch (e) { toast.error((e as Error).message || 'Could not restart'); }
    finally { setBusy(false); }
  };
  const quitNow = async () => {
    setBusy(true);
    try { await dailyChallengeAction(challenge.id, 'quit'); setConfirm(null); toast('You left the challenge.'); }
    catch (e) { toast.error((e as Error).message || 'Could not leave'); }
    finally { setBusy(false); }
  };

  const levelUp = async () => {
    setBusy(true);
    try { await dailyChallengeAction(challenge.id, 'levelup'); setConfirmUp(false); toast.success(`Moved up to ${upTo}. Go.`); }
    catch (e) { toast.error((e as Error).message || 'Could not move up'); }
    finally { setBusy(false); }
  };
  const goAgain = async (lv: DailyLevel) => {
    setBusy(true);
    try {
      await dailyChallengeAction(challenge.id, 'restart', undefined, lv);
      try { localStorage.setItem(`wf.ch.open.${challenge.id}.${today}.1`, JSON.stringify(tasksForDay(challenge, 1).map((t) => t.id))); } catch { /* private mode */ }
      toast.success(`Day 1 again, ${lv} this time.`);
    } catch (e) { toast.error((e as Error).message || 'Could not start'); }
    finally { setBusy(false); }
  };
  /** Logs a pack and celebrates it. False when it could not be saved. */
  const markDone = async (t: ChallengeTask): Promise<boolean> => {
    setBusy(true);
    try {
      const target = taskTarget(t, view.day, total, `${uid}|${challenge.id}`, level);
      const res = await dailyChallengeAction(challenge.id, 'task', { taskId: t.id, amount: target ?? 1 });
      const done = { ...(entry?.daily?.log?.[String(view.day)]?.done ?? {}), [t.id]: target ?? 1 };
      const dayDone = dayComplete(challenge, done, view.day);
      setOpen(null); setTiming(null);
      setParty({
        what: target == null ? t.title : t.unit === 'reps' ? `${target} ${t.title.toLowerCase()}` : `${formatTarget(t, target)} · ${t.title}`,
        day: view.day, total, daysDone: view.doneCount + (dayDone && !view.doneToday ? 1 : 0),
        packsLeft: dayDone ? 0 : tasks.filter((x) => done[x.id] == null).length,
        finished: res.finished, xp: res.xp, tier: res.tier,
      });
      return true;
    } catch (e) { toast.error((e as Error).message || 'Could not save'); return false; }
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
  /** The open pack: today's task in full, how it is done, and what logs it: the timer, or the button. */
  const card = (t: ChallengeTask) => {
    const seconds = timerSeconds(t, taskTarget(t, view.day, total, `${uid}|${challenge.id}`, level));
    const demo = packDemo(t.title);
    return (
      <div className="rounded-2xl border border-accent/50 bg-accent/[0.09] px-6 py-5" style={{ boxShadow: '0 0 60px rgb(var(--accent-rgb) / 0.22)' }}>
        {ask(t)}
        {/* The way to start comes straight after the number, so it is on screen without scrolling. */}
        {seconds != null && <Button fullWidth className="mt-4" onClick={() => { primeBeep(); setTiming({ task: t, seconds }); }} disabled={busy}><Play className="w-4 h-4" fill="currentColor" /> Start the timer</Button>}
        {demo && <div className={s.demo} data-testid="pack-demo"><ExerciseDemo name={demo.name} sex={sex} /></div>}
        {demo?.cues[0] && <p className={s.cue}>{demo.cues[0].tip}</p>}
        {seconds != null ? (
          <button type="button" onClick={() => { primeBeep(); void markDone(t); }} disabled={busy} className="block w-full text-center text-xs text-text-secondary underline mt-2 py-2.5 disabled:opacity-50">Did it without the timer? Mark it done</button>
        ) : (
          <>
            <Button fullWidth className="mt-5" onClick={() => { primeBeep(); void markDone(t); }} loading={busy}><Flame className="w-4 h-4" /> {all && tasks.length > 1 ? 'Mark it done' : `Mark day ${view.day} done`}</Button>
            <p className="text-center text-[11px] text-text-tertiary mt-2">Do it first, then mark it done.</p>
          </>
        )}
      </div>
    );
  };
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
    <div className="rounded-2xl border border-white/10 bg-surface p-3">
      <p className="text-xs font-bold text-white mb-2">Your level</p>
      <div role="radiogroup" aria-label="Your level" className="grid grid-cols-3 gap-2">
        {DAILY_LEVELS.map((l) => (
          <button key={l.id} type="button" role="radio" aria-checked={pick === l.id} onClick={() => setPick(l.id)}
            className={`h-10 rounded-full border text-sm font-semibold transition-colors ${pick === l.id ? 'border-accent bg-accent/10 text-white shadow-[0_0_16px_-4px_rgb(var(--accent-rgb)/.7)]' : 'border-white/12 text-text-secondary hover:text-white'}`}>
            {l.label}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-text-tertiary mt-2">{sample?.title}: {span(pick)}. Finish for the {TIER_LABEL[LEVEL_TIER[pick]]} badge.{nextLevel(pick) ? ' You can move up a level after a week.' : ''}</p>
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
            {earned && <div className="mt-4"><TierBadge tier={earned} size="lg" /></div>}
          </div>
          <DayGrid view={view} />
          {!alreadyShared && <Button fullWidth onClick={() => setSharing(true)}><Send className="w-4 h-4" /> Post it to the community</Button>}
          {live && higher.length > 0 && (
            <div className="rounded-2xl border border-white/10 bg-surface p-3">
              <p className="text-xs font-bold text-white">Go again for a higher badge</p>
              <p className="text-[11px] text-text-tertiary mt-0.5">Starts from day 1. Your {earned ? TIER_LABEL[earned] : ''} badge is kept until you beat it.</p>
              <div className="grid grid-cols-2 gap-2 mt-2">
                {higher.map((l) => (
                  <button key={l.id} type="button" disabled={busy} onClick={() => goAgain(l.id)} className="h-10 rounded-full border border-white/12 text-sm font-semibold text-white hover:border-accent disabled:opacity-50 flex items-center justify-center gap-1.5">
                    {l.label} <TierBadge tier={LEVEL_TIER[l.id]} />
                  </button>
                ))}
              </div>
            </div>
          )}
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
          {levels && (
            <div className="flex items-center gap-2 mt-1.5">
              <TierBadge level={level} />
              {upTo && <button type="button" onClick={() => setConfirmUp(true)} className="inline-flex items-center gap-1 text-[11px] font-bold text-accent"><ArrowUp className="w-3 h-3" /> Ready for more? Move up to {upTo}</button>}
            </div>
          )}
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

      <Modal open={confirmUp} onClose={() => { if (!busy) setConfirmUp(false); }} title={`Move up to ${upTo ?? ''}?`}>
        {upTo && (
          <div className="space-y-3">
            <p className="text-sm text-text-secondary">Your days done and your streak stay. From your next day the targets go up{sample ? `: ${span(upTo)} at this level` : ''}.</p>
            <p className="text-sm text-text-secondary">{view.day <= levelUpDeadline(total)
              ? `Finish from here and you earn the ${TIER_LABEL[LEVEL_TIER[upTo]]} badge.`
              : `It is past the halfway day, so this run still pays the ${TIER_LABEL[LEVEL_TIER[level]]} badge. The harder targets are for you.`} You cannot move back down.</p>
            <Button fullWidth onClick={levelUp} loading={busy}><ArrowUp className="w-4 h-4" /> Move up to {upTo}</Button>
            <button type="button" onClick={() => setConfirmUp(false)} disabled={busy} className="w-full text-center text-xs text-text-tertiary py-1">Stay at {level}</button>
          </div>
        )}
      </Modal>

      {(view.state === 'active' || view.state === 'failed') && (
        confirm ? (
          <div data-testid="run-confirm" className="mt-5 rounded-2xl border border-white/10 p-4 space-y-3" style={{ backgroundColor: 'var(--card-glass-bg)' }}>
            <p className="text-sm font-black text-white">{confirm === 'quit' ? 'Leave the challenge?' : 'Restart from day 1?'}</p>
            <p className="text-xs text-text-secondary">
              {confirm === 'quit'
                ? `Your run ends here. You can join again while the challenge is open.`
                : `Your ${view.doneCount} ${view.doneCount === 1 ? 'day' : 'days'} done are wiped and day 1 starts today.`}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="ghost" onClick={() => setConfirm(null)} disabled={busy}>Cancel</Button>
              <Button onClick={confirm === 'quit' ? quitNow : restartNow} loading={busy}>{confirm === 'quit' ? 'Leave' : 'Restart'}</Button>
            </div>
          </div>
        ) : (
          // Set apart from the button above it, and one full-width button when
          // there is no Restart beside it (a run that is already over).
          <div className={`mt-5 grid gap-2 ${view.state === 'active' && live ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {view.state === 'active' && live && (
              <button type="button" onClick={() => setConfirm('restart')} className="flex items-center justify-center gap-1.5 h-11 rounded-xl border border-white/10 text-xs font-bold text-text-secondary hover:text-white"><RotateCcw className="w-3.5 h-3.5" /> Restart</button>
            )}
            <button type="button" onClick={() => setConfirm('quit')} className="flex items-center justify-center gap-1.5 h-11 rounded-xl border border-white/10 text-xs font-bold text-text-secondary hover:text-white"><LogOut className="w-3.5 h-3.5" /> Leave challenge</button>
          </div>
        )
      )}

      {timing && <PackTimer title={timing.task.title} seconds={timing.seconds} onDone={() => markDone(timing.task)} onClose={() => setTiming(null)} />}
      {party && <DayParty party={party} title={challenge.title} onClose={() => setParty(null)} onShare={alreadyShared ? undefined : () => { setParty(null); setSharing(true); }} />}

      <ShareToChannel open={sharing} onClose={() => setSharing(false)} print={print} title={challenge.title}
        line={view.state === 'complete' ? `All ${total} days done` : `Day ${view.day} of ${total}`}
        onShare={(input) => shareChallengeDay(challenge.id, input)} />
    </div>
  );
}
