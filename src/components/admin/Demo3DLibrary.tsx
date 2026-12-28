'use client';

import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { ExerciseDemo } from '@/components/workout/ExerciseDemo';
import { with3D, isDemoUrl, demoIdFor } from '@/lib/demo3d/find';
import type { ExerciseVideo } from '@/types';

const PAGE = 24;

/**
 * The 3D exercises, which are part of the app rather than uploads: what members
 * see in place of a clip. Read-only; tap one to play it.
 */
export function Demo3DLibrary({ clips }: { clips: ExerciseVideo[] }) {
  const all = useMemo(() => with3D(clips).filter((v) => isDemoUrl(v.videoUrl)), [clips]);
  const covered = useMemo(() => clips.filter((c) => demoIdFor(c.name)).length, [clips]);
  const [q, setQ] = useState('');
  const [count, setCount] = useState(PAGE);
  const [open, setOpen] = useState<ExerciseVideo | null>(null);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const found = all.filter((v) => { const text = [v.name, ...(v.aliases ?? []), ...(v.muscleGroups ?? [])].join(' ').toLowerCase(); return words.every((w) => text.includes(w)); });

  return (
    <section className="rounded-2xl border border-white/8 bg-surface p-4" aria-label="3D exercises">
      <h3 className="text-sm font-bold text-white">3D exercises ({all.length})</h3>
      <p className="mt-1 text-xs text-text-secondary">Built into the app, so nothing to upload. Members see these first. {covered} of your {clips.length} old clips now have a 3D version, and the other {clips.length - covered} still play as video.</p>
      <label className="mt-3 flex items-center gap-2 h-11 px-3 rounded-xl border border-white/10 bg-surface-elevated">
        <Search className="w-4 h-4 text-text-tertiary" aria-hidden />
        <input value={q} onChange={(e) => { setQ(e.target.value); setCount(PAGE); }} placeholder="Search 3D exercises" aria-label="Search 3D exercises" className="flex-1 min-w-0 bg-transparent text-base text-white outline-none placeholder:text-text-tertiary" />
      </label>
      {found.length === 0 && <p className="mt-4 text-sm text-text-secondary">No 3D exercise with that name.</p>}
      <ul className="mt-3 grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2">
        {found.slice(0, count).map((v) => (
          <li key={v.id}>
            <button type="button" onClick={() => setOpen(v)} className="w-full h-full text-left rounded-xl border border-white/8 bg-surface-elevated p-2 active:scale-[.98] transition-transform">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={v.thumbnailUrl} alt="" loading="lazy" className="d3-still w-full aspect-square" />
              <span className="mt-1 block text-[11px] font-semibold leading-tight text-white">{v.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {found.length > count && (
        <button type="button" onClick={() => setCount((c) => c + PAGE * 2)} className="mt-3 w-full h-11 rounded-xl border border-white/10 text-sm font-semibold text-accent">Show more ({found.length - count} left)</button>
      )}
      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.name ?? ''}>
        {open && (
          <>
            <div className="relative h-72"><ExerciseDemo key={open.id} name={open.name} videoUrl={open.videoUrl} /></div>
            {(open.muscleGroups?.length ?? 0) > 0 && <p className="mt-3 text-sm text-text-secondary">Works: {open.muscleGroups!.join(', ')}</p>}
            {(open.aliases?.length ?? 0) > 0 && <p className="mt-1 text-sm text-text-secondary">Also used for: {open.aliases!.join(', ')}</p>}
          </>
        )}
      </Modal>
    </section>
  );
}
