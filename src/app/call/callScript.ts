import { funnelHit, landingCampaign } from '@/lib/funnel';
import { matchCall, type CallGoal, type CallPlace } from '@/lib/callMatch';
import { createClock } from './callClock';
import { LINES, type LineKey } from './callLines';
import { createPicture } from './callPicture';
import { createSound } from './callSound';

/**
 * Plays /call: the phone rings, the caller is you one year from now, he talks
 * until the line drops, comes back and asks what stopped you, then sends a
 * training log whose blanks lead to one of the free week programs.
 * Returns a function that stops everything.
 */
type Why = 'time' | 'plan' | 'quit';
const STOPPED = Symbol('stopped');
const REASONS: [Why, string][] = [['time', 'I had no time'], ['plan', 'I had no plan'], ['quit', 'I just quit']];
const ABOUT_WHY = { time: 'at', plan: 'ap', quit: 'aq' } as const;
/** The hood close up and off centre: who is calling, before you pick up. */
const HALF_SEEN = { off: [-0.13, -0.1] as [number, number], zoom: 1.22 };
const DIAL = 616;

export function startCall(root: HTMLElement, opts: { open: string[]; days: number; chooser: string }): () => void {
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector(`#${id}`) as T;
  const still = window.matchMedia('(prefers-reduced-motion:reduce)').matches;
  const clock = createClock();
  const sound = createSound(clock);
  const picture = createPicture($('cam'), { now: clock.now, level: sound.level, still });
  const cam = $('cam'), cap = $('cap'), ask = $('ask'), num = $('num'), arc = $('arc');
  let run = 0, gone = false, asleep = false;
  let answeredAt: number | null = null, onCall = false;
  let declines = 0, hangUps = 0, why: Why | null = null;
  let voiceOn = true, captionsOn = true;

  landingCampaign('call');
  funnelHit('call');

  // The story runs as one scene at a time; starting another stops the last.
  const wait = (ms: number) => {
    const id = run;
    return new Promise<void>((resolve, reject) => { clock.after(ms, () => (id === run ? resolve() : reject(STOPPED))); });
  };
  const hush = () => { sound.hush(); sound.ringOff(); cap.textContent = ''; ask.replaceChildren(); };
  const play = (scene: () => Promise<void>) => { run++; hush(); scene().catch((e) => { if (e !== STOPPED) throw e; }); };
  const show = (id: string) => {
    root.querySelectorAll('.s').forEach((el) => el.classList.toggle('on', el.id === id));
    cam.classList.toggle('pip', id === 'log');
  };
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  };
  const talked = () => (answeredAt === null ? 0 : (clock.now() - answeredAt) / 1000);
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const tear = (len: number, vol: number) => { sound.tear(len, vol); picture.tear(len * 1000); };
  const cut = (shot: 'call' | 'close', o = {}) => { tear(0.24, 0.12); clock.after(90, () => picture.show(shot, o)); };
  clock.every(250, () => { if (onCall) $('timer').textContent = mmss(talked()); });

  // He talks, and the words appear as he says them.
  const captions = (key: LineKey, where: HTMLElement, alive: () => boolean) => {
    const from = clock.now();
    let shown = -1;
    const timer = clock.every(50, () => {
      if (!alive()) { clock.clear(timer); return; }
      const t = (clock.now() - from) / 1000, i = LINES[key].c.filter(([at]) => t >= at).length - 1;
      if (i !== shown) { shown = i; where.textContent = captionsOn && i >= 0 ? LINES[key].c[i][1] : ''; }
    });
    return timer;
  };
  const say = async (key: LineKey, gap = 260, where = cap) => {
    const id = run;
    sound.speak(key);
    const timer = captions(key, where, () => id === run);
    try { await wait(LINES[key].d * 1000); } finally { clock.clear(timer); }
    if (gap) await wait(gap);
  };

  // Answers. Eight quiet seconds and he gets impatient, once.
  const choose = <K extends string>(host: HTMLElement, choices: [K, string][], draw: (text: string) => HTMLButtonElement) =>
    new Promise<{ key: K; text: string; button: HTMLButtonElement }>((resolve) => {
      host.replaceChildren(...choices.map(([key, text]) => {
        const button = draw(text);
        button.type = 'button';
        button.onclick = () => resolve({ key, text, button });
        return button;
      }));
    });
  const impatient = async <T>(answer: Promise<T>, where: HTMLElement) => {
    const id = run;
    let waiting = true, talking: number | undefined;
    const alive = () => waiting && id === run;
    const timer = clock.after(8000, () => {
      if (!alive()) return;
      picture.lean(0.16); sound.speak('nag'); talking = captions('nag', where, alive);
      clock.after(LINES.nag.d * 1000, () => { if (alive()) { clock.clear(talking); where.textContent = ''; } });
    });
    const picked = await answer;
    waiting = false; clock.clear(timer); clock.clear(talking); sound.hush(); where.textContent = '';
    return picked;
  };

  // The phone.
  const ringing = (line: string) => {
    onCall = false; $('ringline').textContent = line;
    picture.show('close', { ...HALF_SEEN, dark: 0.8 }); show('ring'); sound.ringOn();
  };
  const connect = async () => {
    picture.show('close', { ...HALF_SEEN, dark: 0.3 }); show('conn'); picture.load('call');
    const from = clock.now(), length = 2900;
    let shown = 366;
    for (let p = 0; p < 1; p = (clock.now() - from) / length) {
      const days = Math.max(0, Math.ceil(365 * Math.pow(1 - p, 2.2)));
      if (days !== shown) {
        if (Math.random() < 0.6) sound.tick(0.04 + 0.05 * p);
        shown = days; num.textContent = String(days); $('connline').textContent = days === 1 ? '1 day away' : `${days} days away`;
      }
      arc.style.strokeDashoffset = String(DIAL * (1 - p));
      await wait(33);
    }
    num.textContent = '0'; sound.thud();
    await Promise.race([sound.loaded, wait(5000)]);
    await wait(0);
  };
  const pickUp = (shot: 'call' | 'close', o = {}) => { picture.show(shot, o); show('call'); onCall = true; sound.roomOn(); cap.textContent = ''; };
  const whatStoppedYou = async () => {
    picture.lean(0.13);
    await say('r3', 0);
    const { key } = await impatient(choose(ask, REASONS, (t) => el('button', '', t)), cap);
    ask.replaceChildren(); why = key; funnelHit('call_answer'); sound.tick(0.1);
    cut('call'); await wait(420);
    await say(ABOUT_WHY[key], 380);
    cut('close', { lean: 0.05 }); await wait(260);
    await say('b1', 250);
    log();
  };
  const firstCall = async () => {
    await connect();
    answeredAt = clock.now(); tear(0.5, 0.25); pickUp('call', { dark: 0.75 });
    await wait(750);
    await say('h1', 500); picture.dark(1);
    await say('h2', 480);
    await say('h3', 300); cut('close'); await wait(150);
    await say('h4', 420); picture.lean(0.1);
    await say('h5', 520);
    tear(0.35, 0.22); cut('call'); await wait(200); tear(1.2, 0.1);
    await say('h6', 0); tear(0.7, 0.3); await wait(260);
    // The line drops. The clock shows how long they have really stayed.
    sound.roomOff(); picture.show('close', { ...HALF_SEEN, dark: 0.22 }); show('conn'); $('connline').textContent = 'Reconnecting'; sound.hangUpTone();
    const fraction = el('small');
    num.replaceChildren('', fraction);
    for (const from = clock.now(); clock.now() - from < 2600;) {
      const s = talked();
      num.firstChild!.textContent = String(Math.floor(s)); fraction.textContent = `.${String(Math.floor((s % 1) * 1000)).padStart(3, '0')}`;
      arc.style.strokeDashoffset = String(DIAL * (1 - (s % 4) / 4));
      await wait(33);
    }
    tear(0.4, 0.25); pickUp('close'); await wait(350);
    await say('r1', 420); await say('r2', 480);
    await whatStoppedYou();
  };
  const secondCall = async () => {
    await connect();
    answeredAt ??= clock.now(); tear(0.5, 0.25); pickUp('close', { lean: 0.08 });
    await wait(600);
    await say('hung', 450);
    await whatStoppedYou();
  };
  const ended = (title: string, line: string, canCallBack: boolean) => {
    onCall = false; sound.roomOff(); picture.show(picture.shot, { dark: 0.12 });
    $('endtitle').textContent = title; $('endline').textContent = line; $('callback').hidden = !canCallBack; show('end');
  };

  $('start').onclick = () => {
    sound.open(); picture.load('close');
    play(async () => { sound.thud(); picture.show('back', { dark: 0 }); show(''); await wait(900); ringing('One year from now'); });
  };
  $('skip').onclick = () => { voiceOn = false; log(); };
  $('answer').onclick = () => play(hangUps ? secondCall : firstCall);
  $('decline').onclick = () => {
    declines++;
    play(async () => {
      ended(declines < 2 ? 'You declined.' : 'Declined. Again.', '', false);
      await wait(700); picture.dark(0.35);
      if (declines < 2) { await say('dec', 900, $('endline')); ringing('Still one year from now'); } else { await say('dec2', 500, $('endline')); log(); }
    });
  };
  $('hangup').onclick = () => {
    hangUps++;
    const length = mmss(talked());
    play(async () => {
      sound.thud(); sound.hangUpTone(); ended('You hung up on yourself.', length, true);
      if (hangUps < 2) { await wait(4200); ringing("He's calling back"); } else { await wait(1300); await say('hung2', 0, $('endline')); $('endline').textContent = ''; }
    });
  };
  $('callback').onclick = () => play(secondCall);
  $('sound').onclick = () => { voiceOn = !voiceOn; sound.mute(!voiceOn); $('sound').setAttribute('aria-pressed', String(voiceOn)); };
  $('captions').onclick = () => { captionsOn = !captionsOn; $('captions').setAttribute('aria-pressed', String(captionsOn)); if (!captionsOn) cap.textContent = ''; };

  // The training log he sends: every day ticked but the first.
  const goodbye = (said: HTMLElement) => {
    if (!cam.classList.contains('gone')) { tear(0.25, 0.2); sound.hangUpTone(); }
    onCall = false; sound.roomOff(); cam.classList.add('gone');
    said.textContent = answeredAt === null ? '' : `Call ended ${mmss(talked())}`; answeredAt = null;
  };
  /** Leaving for the program: nothing keeps talking behind the next page. */
  const leave = () => { funnelHit('call_start'); run++; asleep = true; hush(); sound.roomOff(); sound.pause(); cam.classList.add('gone'); };
  const log = () => play(async () => {
    const sheet = $('sheet'), page = sheet.parentElement!, talks = sound.opened && voiceOn;
    onCall = true; if (talks) sound.roomOn();
    if (talks) picture.show('close');
    cam.classList.toggle('gone', !talks);
    const name = el('p', 'n', 'Name'), days = el('ul', 'days'), rows = el('div'), question = el('div'), said = el('p'), dayOne = el('li', 'me', 'Day 1');
    name.append(el('span', 'pen', 'YOU'));
    for (const d of [365, 364, 363]) { const li = el('li', '', `Day ${d}`); li.append(el('span', 'pen', 'done')); days.append(li); }
    dayOne.append(el('span', '', 'not started')); days.append(dayOne);
    said.id = 'said'; said.setAttribute('aria-live', 'polite');
    sheet.replaceChildren(el('p', 'br', 'Warfare Fitness'), el('h2', '', 'Training log'), name, days, rows, question, said);
    show('log'); page.scrollTop = 0; tear(0.12, 0.08);

    const write = (label: string, value: string) => { const r = el('p', 'f', label); r.append(el('span', 'pen w', value)); rows.append(r); };
    const react = async (key: LineKey) => {
      if (voiceOn) await say(key, 200, said);
      else { said.textContent = LINES[key].c.map(([, words]) => words).join(' '); await wait(1500); }
      said.textContent = '';
    };
    const askFor = async <K extends string>(title: string, label: string, choices: [K, string][]) => {
      const box = el('div', 'q'), list = el('div');
      box.append(el('h3', '', title), list); question.replaceChildren(box);
      requestAnimationFrame(() => page.scrollTo({ top: page.scrollHeight, behavior: still ? 'auto' : 'smooth' }));
      const answer = choose(list, choices, (t) => { const b = el('button'); b.append(el('i'), t); return b; });
      const { key, text, button } = await (voiceOn ? impatient(answer, said) : answer);
      button.classList.add('on'); list.querySelectorAll('button').forEach((b) => { b.disabled = true; }); sound.tick(0.08);
      await wait(520);
      question.replaceChildren(); write(label, text);
      return key;
    };

    await wait(700);
    if (why) write('What stopped you', { time: 'No time', plan: 'No plan', quit: 'I quit' }[why]);
    else {
      why = await askFor('What stopped you last time?', 'What stopped you', REASONS);
      funnelHit('call_answer'); await react(ABOUT_WHY[why]);
    }
    const goal = await askFor<CallGoal>('What do you want?', 'Goal', [['fat', 'Lose fat'], ['muscle', 'Build muscle'], ['fit', 'Get fit again']]);
    await react(({ fat: 'gf', muscle: 'gm', fit: 'gg' } as const)[goal]);
    const place = await askFor<CallPlace>('Where are you training?', 'Where', [['home', 'At home'], ['gym', 'At a gym']]);
    await react(place === 'home' ? 'ph' : 'pg');
    const training = (await askFor('Are you training right now?', 'Training now', [['no', 'Not for a while'], ['yes', 'Yeah, I train']])) === 'yes';
    await react(training ? 'ly' : 'ln');

    const program = matchCall({ why, goal, place, training }, opts.open);
    funnelHit('call_match');
    const link = (cls: string, text: string, href: string) => { const a = el('a', cls, text); a.href = href; a.onclick = leave; return a; };
    const card = el('div', 'card'), words = el('div'), more = el('div', 'more'), no = el('button', '', 'Not today');
    if (program) {
      const art = el('img'); art.alt = ''; art.src = `/call/${program.slug}.jpg`;
      words.append(el('b', '', program.name), el('p', '', program.line), el('p', 'm', program.meta), link('go', 'Start day one', `/free-plan/${program.slug}`), el('p', 'hint', `Free for ${opts.days} days. No account, no card.`));
      card.append(art, words); more.append(link('', 'Show me the others', opts.chooser));
    } else {
      words.append(el('b', '', 'Pick your day one'), el('p', 'm', 'Choose the program that suits you.'), link('go', 'See every program', opts.chooser));
      card.append(words);
    }
    no.type = 'button'; more.append(no);
    days.remove(); rows.remove(); question.replaceWith(card, more); page.scrollTop = 0; sound.thud();
    no.onclick = () => {
      no.remove(); asleep = false;
      play(async () => {
        if (sound.opened && voiceOn) { sound.resume(); cam.classList.remove('gone'); picture.dark(1); }
        await react('not'); goodbye(said);
      });
    };
    await react('end');
    if (voiceOn) await react('b2');
    goodbye(said);
  });

  // Hidden tab: the whole call holds its breath. A tap also wakes the sound,
  // because an iPhone will not restart it on its own after a real call.
  const onVisibility = () => {
    if (document.hidden) { clock.pause(); sound.pause(); } else { clock.resume(); if (!asleep) sound.resume(); }
  };
  const onTap = () => { if (!asleep && !gone) sound.resume(); };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', sound.pause);
  root.addEventListener('click', onTap);

  return () => {
    gone = true; run++; hush(); clock.stop(); picture.stop(); sound.close();
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', sound.pause);
    root.removeEventListener('click', onTap);
  };
}
