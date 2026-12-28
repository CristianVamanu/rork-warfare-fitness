'use client';

import { useEffect, useRef, useState } from 'react';
import { ExercisePlayer, type Sex } from '@/lib/demo3d/player';
import { DEMO_FILES, type Demo } from '@/lib/demo3d/find';

interface Props {
  demo: Demo;
  sex: Sex;
  /** Which form cue is open, and whether its mistake is being shown. */
  cue: number | null;
  wrong: boolean;
  /** 3D is not available here: the caller shows the video instead. */
  onFail: () => void;
}

const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();

/** One exercise in 3D, with the ring on the floor. Loaded only when it is needed (three.js is big). */
export default function Demo3D({ demo, sex, cue, wrong, onFail }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLElement>(null);
  const player = useRef<ExercisePlayer | null>(null);
  const fail = useRef(onFail); fail.current = onFail;
  const [ready, setReady] = useState('');
  const want = `${demo.id}-${sex}`;

  useEffect(() => {
    let p: ExercisePlayer;
    // A fresh canvas each time: phones allow only a few 3D views, so this one is given back in full when it closes.
    const canvas = document.createElement('canvas');
    box.current!.append(canvas);
    try {
      p = new ExercisePlayer(canvas, {
        data: DEMO_FILES, accent: accent(), background: null, inset: { top: 2, bottom: 15, side: 4 },
        onRing: (r) => { if (r && ring.current) Object.assign(ring.current.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` }); },
      });
    } catch { canvas.remove(); fail.current(); return; }
    player.current = p;
    const theme = new MutationObserver(() => p.setColors(accent(), null));
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
    return () => { theme.disconnect(); p.dispose(); canvas.remove(); player.current = null; };
  }, []);

  useEffect(() => {
    let live = true; const p = player.current; if (!p) return;
    p.load(demo.id, sex, demo.muscles.map(([, share]) => share)).then((ok) => {
      if (!ok || !live) return;
      p.survey(demo.cues.map((c) => c.id));
      setReady(`${demo.id}-${sex}`);
      p.prime(demo.id, sex === 'male' ? 'female' : 'male').catch(() => {});
    }).catch(() => { if (live) fail.current(); });
    return () => { live = false; };
  }, [demo, sex]);

  useEffect(() => {
    const c = cue === null ? null : demo.cues[cue];
    if (ready === want) player.current?.compare(c ? { id: c.id, region: c.region } : null, wrong);
  }, [cue, wrong, ready, want, demo]);

  return (
    <>
      <i ref={ring} aria-hidden className="sl-ring" style={{ opacity: ready ? 1 : 0 }} />
      <div ref={box} role="img" aria-label={`3D demo of ${demo.name}${wrong ? ', the mistake' : ''}, drag to turn`} className="d3-canvas" style={{ opacity: ready ? 1 : 0 }} />
      {!ready && <span className="sl-wait">Loading demo</span>}
    </>
  );
}
