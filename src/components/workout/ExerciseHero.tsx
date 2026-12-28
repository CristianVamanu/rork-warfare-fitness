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
  onSex: (sex: Sex) => void;
  videoUrl?: string;
  poster?: string;
  /** The program's own form note, for exercises without a 3D demo. */
  tip?: string;
}

/** The exercise itself: 3D when there is a hand-checked match, else its video. Mount with key={name}. */
export function ExerciseHero({ name, sex, onSex, videoUrl, poster, tip }: Props) {
  const demo = useMemo(() => findDemo(name), [name]);
  const [broken, setBroken] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  // Stays as it was left while the member goes from cue to cue.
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
        {solid && (
          <div className="sl-sex" role="radiogroup" aria-label="Body in the demo">
            {(['male', 'female'] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={sex === s} aria-label={s === 'male' ? 'Male' : 'Female'} onClick={() => onSex(s)}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  {s === 'male' ? <><circle cx="10" cy="14" r="5" /><path d="m14 10 6-6M15 4h5v5" /></> : <><circle cx="12" cy="9" r="5" /><path d="M12 14v7M9 18h6" /></>}
                </svg>
              </button>
            ))}
          </div>
        )}
      </div>
      {cues.length > 0 && (
        <div className="sl-cues" role="group" aria-label="Form cues">
          {cues.slice(0, 3).map((c, i) => (
            <button key={c.label} type="button" aria-pressed={open === i} className={solid && open === i ? (wrong ? 'bad' : 'good') : undefined} onClick={() => { setOpen(open === i ? null : i); }}>{c.label}</button>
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
