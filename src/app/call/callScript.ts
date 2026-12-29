import { funnelHit, landingCampaign } from '@/lib/funnel';
import { matchCall, type CallGoal, type CallPlace, type CallProgram } from '@/lib/callMatch';

/**
 * Plays /call: ring, dropped call, then the chat. Every sound is made here,
 * so there are no audio files. Returns a function that stops everything.
 */
type Choice = [key: string, text: string];
const STOPPED = Symbol('stopped');

export function startCall(root: HTMLElement, opts: { open: string[]; days: number; chooser: string }): () => void {
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector(`#${id}`) as T;
  const still = window.matchMedia('(prefers-reduced-motion:reduce)').matches;
  let run = 0;
  let dead = false;
  let ac: AudioContext | null = null;
  let ringTimer: ReturnType<typeof setInterval> | undefined;
  let scene = 'call';
  let glitch = 0;
  let skip: (() => void) | null = null;
  let declined = false;

  landingCampaign('call');
  funnelHit('call');

  const wait = (ms: number) => new Promise<void>((resolve) => {
    const t = setTimeout(done, ms);
    function done() { clearTimeout(t); skip = null; resolve(); }
    skip = done;
  });
  const show = (id: string) => root.querySelectorAll('.s').forEach((el) => el.classList.toggle('on', el.id === id));

  // Sound.
  const audio = () => {
    try { ac = ac ?? new AudioContext(); void ac.resume(); } catch { /* silent is fine */ }
  };
  const beep = (freq: number, at: number, len: number, vol: number) => {
    if (!ac) return;
    const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle'; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len);
  };
  const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch { /* not on this phone */ } };
  const noise = (len: number) => {
    if (!ac) return;
    const n = ac.createBuffer(1, ac.sampleRate * len, ac.sampleRate), a = n.getChannelData(0);
    let on = 1;
    for (let i = 0; i < a.length; i++) { if (i % 1800 === 0) on = Math.random() < 0.55 ? 1 : 0.12; a[i] = (Math.random() * 2 - 1) * on; }
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.7; g.gain.value = 0.16;
    s.buffer = n; s.connect(f).connect(g).connect(ac.destination); s.start();
  };
  const ringOff = () => { clearInterval(ringTimer); buzz(0); };
  const ringOn = () => {
    const f = () => {
      for (const s of [0, 0.55]) [587, 440, 587, 349].forEach((h, i) => { beep(h, s + i * 0.11, 0.3, 0.26); beep(h / 2, s + i * 0.11, 0.34, 0.15); });
      buzz([350, 150, 350]);
    };
    f(); clearInterval(ringTimer); ringTimer = setInterval(f, 2100);
  };

  // The call.
  const ring = (line: string) => { $('sub').textContent = line; scene = 'back'; show('ring'); ringOn(); };
  const toText = async (title: string, line: string, preview: string) => {
    scene = 'black'; $('eh').textContent = title; $('ep').textContent = line; $('nt').textContent = preview; show('end');
    await wait(1500); if (dead) return;
    beep(880, 0, 0.3, 0.28); beep(1175, 0.12, 0.3, 0.28); buzz(120); $('note').classList.add('on');
  };
  $('start').onclick = async () => { audio(); scene = 'black'; show(''); await wait(900); if (!dead) ring('One year from now'); };
  $('dec').onclick = () => { ringOff(); declined = true; void toText('You declined', 'Like last time.', "I knew you'd do that."); };
  $('acc').onclick = async () => {
    ringOff(); declined = false; $('cap').textContent = ''; $('tm').textContent = '0:00'; scene = 'call'; show('call');
    glitch = performance.now() + 500; noise(0.5);
    await wait(1300); if (dead) return;
    $('tm').textContent = '0:01'; $('cap').textContent = 'Hello? Can you...'; noise(1.1); glitch = performance.now() + 900;
    await wait(1500); if (dead) return;
    $('tm').textContent = '0:03'; $('cap').textContent = "...listen, I haven't got long..."; noise(1.6); glitch = performance.now() + 1600;
    await wait(1700); if (dead) return;
    for (const at of [0, 0.4, 0.8]) beep(480, at, 0.25, 0.2);
    void toText('Call failed', '0:04', "Bad signal. It's you.");
  };

  // The chat.
  const feed = $('feed'), replies = $('opts');
  const down = () => feed.scrollTo({ top: feed.scrollHeight, behavior: still ? 'auto' : 'smooth' });
  const el = (tag: string, cls: string, text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
  const bubble = (text: string, mine = false) => { feed.append(el('div', mine ? 'bub me' : 'bub', text)); down(); };
  const say = async (...lines: string[]) => {
    const id = run;
    for (const line of lines) {
      const dots = el('div', 'bub dots'); dots.append(el('i', ''), el('i', ''), el('i', '')); feed.append(dots); down();
      await wait(Math.min(1900, 550 + line.length * 24));
      dots.remove(); if (dead || id !== run) throw STOPPED;
      bubble(line); beep(990, 0, 0.13, 0.1);
      await wait(380); if (dead || id !== run) throw STOPPED;
    }
  };
  const ask = <K extends string>(choices: [K, string][], quiet?: K) => new Promise<K>((resolve) => {
    replies.replaceChildren(...(choices as Choice[]).map(([key, text]) => {
      const b = el('button', key === quiet ? 'q' : '', text) as HTMLButtonElement; b.type = 'button';
      b.onclick = () => { audio(); replies.replaceChildren(); bubble(text, true); beep(700, 0, 0.08, 0.08); resolve(key as K); };
      return b;
    }));
    requestAnimationFrame(down);
  });
  const link = (text: string, href: string) => {
    const a = el('a', 'go', text) as HTMLAnchorElement; a.href = href; a.onclick = () => funnelHit('call_start'); return a;
  };
  const card = (p: CallProgram) => {
    const c = el('div', 'card'), img = document.createElement('img'), box = el('div', '');
    img.alt = ''; img.src = `/call/${p.slug}.jpg`; img.onload = down;
    box.append(el('b', '', p.name), el('p', '', p.line), el('p', 'q', p.meta), link('Start day one', `/free-plan/${p.slug}`), el('p', 'hint', `Free for ${opts.days} days. No account, no card.`));
    c.append(img, box); feed.append(c); down();
  };
  const seeAll = (text: string) => { const a = link(text, opts.chooser); a.style.flex = 'none'; a.style.marginTop = '8px'; feed.append(a); down(); };
  feed.onclick = () => skip?.(); // a tap hurries him up

  const chat = async () => {
    if (declined) await say("I knew you'd do that.", 'I declined me too.', "It's you. One year from now.");
    else await say("Bad signal. It's you.", 'One year from now.', "Don't put the phone down.");
    await say("I remember today. You were scrolling. Telling yourself you'd start on Monday.", 'So what stopped you last time?');
    const why = await ask([['time', 'I had no time'], ['plan', 'I had no plan'], ['quit', 'I just quit']]);
    funnelHit('call_answer');
    await say(...{
      time: ['I said that too.', 'Then I checked my screen time.', "We don't talk about that."],
      plan: ['Same. I used to walk in, do some curls, look at my phone and go home.', "Turns out it's easier when something tells you what to do next."],
      quit: ["At least you're honest.", 'I quit too. Loads of times.', "I just started again one more time than I quit. That's the whole secret."],
    }[why]);
    await say("Three quick questions and I'll leave you alone. What do you want?");
    const goal = await ask<CallGoal>([['fat', 'Lose fat'], ['muscle', 'Build muscle'], ['fit', 'Get fit again']]);
    await say({ fat: "Good. The stairs get easier too. You'll see.", muscle: "Good. You'll need new t-shirts.", fit: "Good. You'll stop getting out of breath tying your shoes." }[goal], 'Where are you training?');
    const place = await ask<CallPlace>([['home', 'At home'], ['gym', 'At a gym']]);
    await say(place === 'home' ? 'Easy. No commute, no excuses.' : "Alright. Nobody's looking at you in there, by the way.", 'Last one. Are you training right now?');
    const training = (await ask([['no', 'Not for a while'], ['yes', 'Yeah, I train']])) === 'yes';
    await say(training ? 'Then we skip the baby steps.' : "That's fine. Nobody starts fit.", 'Give me a second.');
    const program = matchCall({ why, goal, place, training }, opts.open);
    funnelHit('call_match');
    if (program) { await say('This one. This is where you start.'); card(program); } else { await say('Pick one of these. Just start.'); seeAll('See every program'); }
    await wait(700);
    const next = await ask(program ? [['more', 'Show me the others'], ['no', 'Not today']] : [['no', 'Not today']], 'no');
    if (next === 'more') { await say('Fussy. I remember that about us.'); seeAll('See every program'); }
    else await say("Yeah. That's what I said.", "I'll call again on Monday. You know I will.");
    await ask([['again', 'Play it again']], 'again');
    run++; ring('Still one year from now');
  };
  $('note').onclick = () => {
    $('note').classList.remove('on'); feed.replaceChildren(); replies.replaceChildren(); run++; show('msg');
    chat().catch((e) => { if (e !== STOPPED) throw e; });
  };

  // The picture: slow drift, flicker and grain. It tears when the signal drops.
  const cv = $<HTMLCanvasElement>('cv'), g = cv.getContext('2d'), grain = document.createElement('canvas'), gc = grain.getContext('2d');
  grain.width = grain.height = 160;
  const img: Record<string, HTMLImageElement> = {};
  for (const k of ['back', 'call']) { img[k] = new Image(); img[k].src = `/call/${k}.jpg`; }
  let last = 0, fade = 1, cur = '', frame = 0;
  const draw = (now: number) => {
    frame = requestAnimationFrame(draw);
    if (!g || !gc || now - last < 33 || $('msg').classList.contains('on')) return;
    last = now;
    const W = (cv.width = Math.min(720, cv.clientWidth * 1.5) | 0), H = (cv.height = (W * cv.clientHeight) / Math.max(1, cv.clientWidth) | 0), t = still ? 0 : now / 1000;
    if (scene !== cur) { cur = scene; fade = 0; }
    fade = Math.min(1, fade + 0.07); g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    const pic = img[scene]; if (!pic?.complete || !pic.width || !W || !H) return;
    const k = Math.max(W / pic.width, H / pic.height) * (1.07 + 0.012 * Math.sin(t * 1.4)), w = pic.width * k, h = pic.height * k;
    g.globalAlpha = fade * (0.9 + 0.1 * Math.sin(t * 7) * Math.sin(t * 3.1));
    g.drawImage(pic, (W - w) / 2 + Math.sin(t * 0.9) * W * 0.008, (H - h) / 2 + Math.cos(t * 1.1) * W * 0.008, w, h);
    g.globalAlpha = 1;
    const torn = now < glitch && !still;
    if (torn) for (let i = 0; i < 14; i++) { const y = (Math.random() * H) | 0, hh = 4 + Math.random() * H * 0.07; g.drawImage(cv, 0, y, W, hh, (Math.random() - 0.5) * W * 0.3, y, W, hh); }
    const d = gc.createImageData(160, 160);
    for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.random() * 255; d.data[i + 3] = torn ? 70 : 18; }
    gc.putImageData(d, 0, 0); g.imageSmoothingEnabled = false;
    for (let x = 0; x < W; x += 320) for (let y = 0; y < H; y += 320) g.drawImage(grain, x, y, 320, 320);
    g.imageSmoothingEnabled = true;
  };
  frame = requestAnimationFrame(draw);

  return () => { dead = true; run++; ringOff(); cancelAnimationFrame(frame); skip?.(); void ac?.close().catch(() => {}); };
}
