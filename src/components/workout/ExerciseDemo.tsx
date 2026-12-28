'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState } from 'react';
import { DEMO_EDITION, DEMO_FILES, demoStill, findDemo, isDemoUrl } from '@/lib/demo3d/find';
import type { Sex } from '@/lib/demo3d/player';
import { LoopClip } from './LoopClip';

const Demo3D = dynamic(() => import('./Demo3D'), { ssr: false });

/** The body the member last picked on the workout screen. */
export function savedDemoSex(): Sex | null {
  try { const v = localStorage.getItem('wf:demoSex'); return v === 'male' || v === 'female' ? v : null; } catch { return null; }
}

/** A still for lists: the 3D demo's own picture, else the library's. Null when there is neither. */
export const stillFor = (name: string, videoUrl?: string, thumb?: string) => { const d = findDemo(name, videoUrl); return d ? demoStill(d.id) : thumb || undefined; };

/** True when `still` is one of ours, which the theme tints (see .d3-still). */
export const stillClass = (src?: string) => (src?.startsWith(DEMO_FILES) ? 'd3-still' : '');

/** Fetches a demo ahead of time, so it is there when its card comes up. */
export function preloadDemo(name: string, videoUrl?: string, sex: Sex = 'male') {
  const d = findDemo(name, videoUrl);
  if (d) fetch(`${DEMO_FILES}/clips/${d.id}-${sex}.bin?v=${DEMO_EDITION}`).then((r) => r.arrayBuffer()).catch(() => {});
}

/**
 * An exercise being shown: in 3D when there is a match, else its video. Fills
 * its (positioned) parent. `quiet` leaves touches to whatever is behind it.
 */
export function ExerciseDemo({ name, videoUrl, poster, sex, quiet, className = '', onFail }: { name: string; videoUrl?: string; poster?: string; sex?: Sex | null; quiet?: boolean; className?: string; onFail?: () => void }) {
  const demo = useMemo(() => findDemo(name, videoUrl), [name, videoUrl]);
  const [broken, setBroken] = useState(false);
  const [body, setBody] = useState<Sex>(sex ?? 'male');
  useEffect(() => { setBody(savedDemoSex() ?? sex ?? 'male'); }, [sex]);
  const clip = videoUrl && !isDemoUrl(videoUrl) ? videoUrl : undefined;
  if (demo && !broken) return <div className={`d3-box ${quiet ? 'pointer-events-none' : ''}`}><Demo3D demo={demo} sex={body} cue={null} wrong={false} onFail={() => setBroken(true)} /></div>;
  if (clip) return <LoopClip src={clip} poster={poster} onFail={onFail} className={className} />;
  // No 3D on this device and no clip: the still is better than nothing.
  // eslint-disable-next-line @next/next/no-img-element
  return demo ? <img src={demoStill(demo.id)} alt="" className="d3-still absolute inset-0 w-full h-full object-contain" /> : null;
}
