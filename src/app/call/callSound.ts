import type { CallClock } from './callClock';
import { LINES, type LineKey } from './callLines';

/**
 * All the sound on /call. The bell and the voice are our own recordings in
 * /public/call, fetched after the first tap; the hum of the line, the tearing
 * and the hang-up tone are made here. Until open() runs, everything is silent.
 */
export function createSound(clock: CallClock) {
  let ac: AudioContext | null = null;
  let out: GainNode, meter: AnalyserNode;
  let bell: AudioBuffer | null = null, voice: AudioBuffer | null = null;
  let talking: AudioBufferSourceNode | null = null, ringing: AudioBufferSourceNode | null = null, ringTimer: number | undefined;
  let room: { gain: GainNode; nodes: AudioScheduledSourceNode[] } | null = null;
  let loading: Promise<unknown> = Promise.resolve();
  const wave = new Uint8Array(512);

  const load = async (ctx: AudioContext, url: string) => {
    const data = await (await fetch(url)).arrayBuffer();
    // The callback form, because older iPhones have no promise version.
    return new Promise<AudioBuffer>((resolve, reject) => { void ctx.decodeAudioData(data, resolve, reject)?.catch(reject); });
  };
  const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch { /* not on this phone */ } };
  const stopNode = (n: AudioScheduledSourceNode | null) => { try { n?.stop(); } catch { /* already over */ } };
  const play = (buffer: AudioBuffer | null, to: AudioNode, from = 0, len?: number) => {
    if (!ac || !buffer) return null;
    const n = ac.createBufferSource();
    n.buffer = buffer; n.connect(to); n.start(0, from, len);
    return n;
  };
  const noise = (len: number, shape: (i: number) => number) => {
    if (!ac) return null;
    const b = ac.createBuffer(1, Math.ceil(ac.sampleRate * len), ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = shape(i);
    return b;
  };
  const band = (n: AudioNode, freq: number, vol: number, to: AudioNode) => {
    if (!ac) return;
    const f = ac.createBiquadFilter(), g = ac.createGain();
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.55; g.gain.value = vol;
    n.connect(f).connect(g).connect(to);
  };

  return {
    /** Must run inside a tap. */
    open() {
      if (ac) { void ac.resume(); return; }
      try {
        const nav = navigator as Navigator & { audioSession?: { type: string } };
        if (nav.audioSession) nav.audioSession.type = 'playback'; // iPhone: play with the silent switch on
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        ac = new Ctx();
        void ac.resume();
        out = ac.createGain(); meter = ac.createAnalyser(); meter.fftSize = 512; meter.connect(out);
        const limit = ac.createDynamicsCompressor(), trim = ac.createGain();
        limit.threshold.value = -5; limit.knee.value = 2; limit.ratio.value = 20; limit.attack.value = 0.002; limit.release.value = 0.12;
        trim.gain.value = 0.7;
        out.connect(limit).connect(trim).connect(ac.destination);
        loading = Promise.all([
          load(ac, '/call/ring.mp3').then((b) => { bell = b; }),
          load(ac, '/call/voice.mp3').then((b) => { voice = b; }),
        ]).catch(() => undefined); // captions carry the story without it
      } catch { ac = null; }
    },
    get opened() { return !!ac; },
    get loaded() { return loading; },
    mute(off: boolean) { if (ac) out.gain.value = off ? 0 : 1; },
    pause() { buzz(0); if (ac?.state === 'running') void ac.suspend().catch(() => undefined); },
    resume() { if (ac && ac.state !== 'running' && ac.state !== 'closed') void ac.resume().catch(() => undefined); },
    close() { buzz(0); void ac?.close().catch(() => undefined); ac = null; },

    speak(key: LineKey) { stopNode(talking); talking = ac ? play(voice, meter, LINES[key].a, LINES[key].d) : null; },
    hush() { stopNode(talking); talking = null; },
    /** How loud he is right now, 0 to 1. Drives his head. */
    level() {
      if (!ac || !talking) return 0;
      meter.getByteTimeDomainData(wave);
      let sum = 0;
      for (const x of wave) sum += (x - 128) ** 2;
      return Math.min(1, Math.sqrt(sum / wave.length) / 34);
    },
    ringOn() {
      const f = () => { if (ac) { stopNode(ringing); ringing = play(bell, out); } buzz([400, 200, 400]); };
      clock.clear(ringTimer); f(); ringTimer = clock.every(3000, f);
    },
    ringOff() { clock.clear(ringTimer); stopNode(ringing); ringing = null; buzz(0); },

    /** The low hum and hiss of a bad line, under the whole call. */
    roomOn() {
      if (!ac || room) return;
      const gain = ac.createGain(), nodes: AudioScheduledSourceNode[] = [];
      gain.gain.setValueAtTime(0, ac.currentTime); gain.gain.linearRampToValueAtTime(1, ac.currentTime + 0.8); gain.connect(out);
      for (const [freq, vol] of [[36.7, 0.16], [73.6, 0.1], [110.3, 0.035], [146.4, 0.012]]) {
        const o = ac.createOscillator(), g = ac.createGain(), slow = ac.createOscillator(), depth = ac.createGain();
        o.frequency.value = freq; g.gain.value = vol; slow.frequency.value = 0.13 + freq / 900; depth.gain.value = vol * 0.4;
        slow.connect(depth).connect(g.gain); o.connect(g).connect(gain); o.start(); slow.start(); nodes.push(o, slow);
      }
      const hiss = ac.createBufferSource();
      hiss.buffer = noise(3, () => (Math.random() * 2 - 1) * (Math.random() < 0.0004 ? 6 : 1)); hiss.loop = true;
      band(hiss, 1500, 0.013, gain); hiss.start(); nodes.push(hiss);
      room = { gain, nodes };
    },
    roomOff() {
      if (!room || !ac) return;
      const { gain, nodes } = room, t = ac.currentTime; room = null;
      gain.gain.cancelScheduledValues(t); gain.gain.setTargetAtTime(0, t, 0.06);
      nodes.forEach((n) => n.stop(t + 0.5));
    },
    tear(len: number, vol: number) {
      if (!ac) return;
      let hold = 0, on = 1;
      const b = noise(len, (i) => { if (i % 700 === 0) on = Math.random() < 0.6 ? 1 : 0.08; if (i % 7 === 0) hold = Math.random() * 2 - 1; return hold * on; });
      const n = ac.createBufferSource(); n.buffer = b; band(n, 1500, vol, out); n.start();
    },
    thud() {
      if (!ac) return;
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(34, t + 0.4);
      g.gain.setValueAtTime(0.8, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
      o.connect(g).connect(out); o.start(t); o.stop(t + 0.9);
    },
    tick(vol: number) {
      if (!ac) return;
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = 'square'; o.frequency.value = 1900; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.03);
      o.connect(g).connect(out); o.start(t); o.stop(t + 0.04);
    },
    hangUpTone() {
      if (!ac) return;
      for (const at of [0, 0.36, 0.72]) for (const freq of [400, 404]) {
        const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
        o.frequency.value = freq; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.13, t + 0.01);
        g.gain.setValueAtTime(0.13, t + 0.2); g.gain.linearRampToValueAtTime(0, t + 0.215);
        o.connect(g).connect(out); o.start(t); o.stop(t + 0.22);
      }
    },
  };
}
export type CallSound = ReturnType<typeof createSound>;
