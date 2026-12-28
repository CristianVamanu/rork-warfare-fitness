'use client';

import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { ExercisePlayer, type Sex } from '@/lib/demo3d/player';
import { demoLibrary } from '@/lib/demo3d/ahead';
import { DEMO_FILES, demoStill, type Demo } from '@/lib/demo3d/find';

interface Props {
  demo: Demo;
  sex: Sex;
  /** Which form cue is open, and whether its mistake is being shown. */
  cue: number | null;
  wrong: boolean;
  /** 3D is not available here: the caller shows the video instead. */
  onFail: () => void;
  /** Shows the button that puts the view back once it has been turned. */
  reset?: boolean;
}

const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();

/**
 * The 3D view of the last demo that closed, kept for the next one. Building
 * one takes a phone longer than anything else here, and going to the next
 * exercise closes one demo and opens another.
 */
let spare: ExercisePlayer | null = null;
let clearing: ReturnType<typeof setTimeout> | undefined;
const INSET = { top: 16, bottom: 15, side: 6 };

function takePlayer() {
  clearTimeout(clearing);
  const kept = spare; spare = null;
  if (kept && !kept.lost) { kept.setColors(accent(), null); return kept; }
  kept?.dispose();
  return new ExercisePlayer(document.createElement('canvas'), { data: DEMO_FILES, library: demoLibrary, accent: accent(), background: null, inset: INSET });
}

function givePlayer(p: ExercisePlayer) {
  p.options.onTurned = undefined;
  p.park(); p.canvas.remove();
  if (spare || p.lost) { p.dispose(); return; }
  spare = p;
  // Nobody opened another: give the phone its memory back.
  clearing = setTimeout(() => { spare?.dispose(); spare = null; }, 60_000);
}

/** One exercise in 3D. Loaded only when it is needed (three.js is big). */
export default function Demo3D({ demo, sex, cue, wrong, onFail, reset }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const player = useRef<ExercisePlayer | null>(null);
  const fail = useRef(onFail); fail.current = onFail;
  const [ready, setReady] = useState('');
  const [slow, setSlow] = useState(false);
  const [turned, setTurned] = useState(false);
  const want = `${demo.id}-${sex}`;

  useEffect(() => {
    let p: ExercisePlayer;
    try { p = takePlayer(); } catch { fail.current(); return; }
    p.options.onTurned = setTurned;
    box.current!.append(p.canvas);
    player.current = p;
    const theme = new MutationObserver(() => p.setColors(accent(), null));
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
    return () => { theme.disconnect(); player.current = null; givePlayer(p); };
  }, []);

  useEffect(() => {
    let live = true; const p = player.current; if (!p) return;
    p.load(demo.id, sex, demo.muscles.map(([, share]) => share)).then((ok) => {
      if (!ok || !live) return;
      p.survey(demo.cues.map((c) => c.id));
      setReady(`${demo.id}-${sex}`);
    }).catch(() => { if (live) fail.current(); });
    return () => { live = false; };
  }, [demo, sex]);

  useEffect(() => { const t = setTimeout(() => setSlow(true), 400); return () => clearTimeout(t); }, []);

  // The other body too, once this one shows and the phone has nothing better to do.
  useEffect(() => {
    if (!ready || !reset) return;
    const t = setTimeout(() => { player.current?.prime(demo.id, sex === 'male' ? 'female' : 'male').catch(() => {}); }, 4000);
    return () => clearTimeout(t);
  }, [ready, reset, demo, sex]);

  useEffect(() => {
    const c = cue === null ? null : demo.cues[cue];
    if (ready === want) player.current?.compare(c ? { id: c.id, region: c.region } : null, wrong);
  }, [cue, wrong, ready, want, demo]);

  return (
    <>
      {/* Its picture, only when the 3D is slow to come. It is drawn at another size and in another
          pose, so the two are never on screen together: fading one into the other looks like a zoom. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {!ready && <img src={demoStill(demo.id)} alt="" aria-hidden className="d3-still d3-poster" style={{ opacity: slow ? 1 : 0 }} />}
      <div ref={box} role="img" aria-label={`3D demo of ${demo.name}${wrong ? ', the mistake' : ''}, drag to turn`} className="d3-canvas" style={{ opacity: ready ? 1 : 0 }} />
      {reset && turned && (
        <button type="button" className="d3-reset" aria-label="Reset the view" onClick={() => player.current?.reset()}>
          <RotateCcw aria-hidden />
        </button>
      )}
    </>
  );
}
