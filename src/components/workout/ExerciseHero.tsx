'use client';

import dynamic from 'next/dynamic';
import { useMemo, useState } from 'react';
import { findDemo } from '@/lib/demo3d/find';
import type { Sex } from '@/lib/demo3d/player';
import { LoopClip } from './LoopClip';

const Demo3D = dynamic(() => import('./Demo3D'), { ssr: false });

interface Props {
  name: string;
  sex: Sex;
  videoUrl?: string;
  poster?: string;
  /** The program's own form note, for exercises without a 3D demo. */
  tip?: string;
}

/** The exercise itself: 3D when there is a hand-checked match, else its video. Mount with key={name}. */
export function ExerciseHero({ name, sex, videoUrl, poster, tip }: Props) {
  const demo = useMemo(() => findDemo(name), [name]);
  const [broken, setBroken] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [wrong, setWrong] = useState(false);
  const cues = demo ? demo.cues : tip ? [{ label: 'Form tip', tip, mistake: '' }] : [];
  const cue = open === null ? null : cues[open];
  const solid = demo && !broken;

  return (
    <section className="sl-hero" aria-label={`${name} demo`}>
      <div className="sl-stage">
        {solid ? <Demo3D demo={demo} sex={sex} cue={open} wrong={wrong} onFail={() => setBroken(true)} />
          : videoUrl ? <LoopClip key={videoUrl} src={videoUrl} poster={poster} className="sl-clip" />
          : <span className="sl-wait">No demo for this one yet</span>}
      </div>
      {cues.length > 0 && (
        <div className="sl-cues" role="group" aria-label="Form cues">
          {cues.slice(0, 3).map((c, i) => (
            <button key={c.label} type="button" aria-pressed={open === i} onClick={() => { setOpen(open === i ? null : i); setWrong(false); }}>{c.label}</button>
          ))}
        </div>
      )}
      {cue && (
        <div className="sl-tip" role="status">
          <p>{wrong ? `${cue.mistake}. ${cue.tip}` : cue.tip}</p>
          {solid && <button type="button" className="sl-pill" aria-pressed={wrong} onClick={() => setWrong((w) => !w)}>{wrong ? 'Show right' : 'Show wrong'}</button>}
        </div>
      )}
    </section>
  );
}
