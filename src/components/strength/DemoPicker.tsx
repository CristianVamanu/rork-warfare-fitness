'use client';

import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { exerciseKey } from '@/lib/exerciseName';
import { pickDemoClip } from '@/lib/strength/demoClip';
import type { ExerciseModel } from '@/lib/strength/engine';

export interface LibraryClip { name: string; videoUrl: string; thumbnailUrl?: string; aliases?: string[] }

const clipVideo = 'w-full aspect-square object-contain bg-white rounded-xl';

/**
 * Admin: the demo clip members see on each ranked lift's page. Every lift
 * shows the clip playing now. "Change" opens a search over the exercise
 * library where each result plays, so the right variation is picked by eye.
 */
export function DemoPicker({ lifts, demos, library, busy, onSave }: {
  lifts: ExerciseModel[];
  demos: Record<string, { videoUrl: string; name: string } | null>;
  library: LibraryClip[];
  busy: string;
  onSave: (liftId: string, clip: LibraryClip | null) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [q, setQ] = useState('');

  const results = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return library.filter((c) => { const n = c.name.toLowerCase(); return words.every((w) => n.includes(w)); }).slice(0, 12);
  }, [q, library]);

  if (library.length === 0) return <Card className="p-4 text-sm text-text-secondary">Loading your exercise library.</Card>;

  return (
    <div className="space-y-3">
      <p className="text-xs text-text-secondary">This is the clip members see on each lift&apos;s rank page. Tap Change to search your {library.length} clips and watch each one before choosing.</p>
      {lifts.map((m) => {
        const chosen = demos?.[m.id] ?? null;
        const auto = chosen ? null : pickDemoClip(m.id, [...m.keys, exerciseKey(m.name)], library);
        const showing = chosen ?? (auto ? { videoUrl: auto.videoUrl, name: auto.name } : null);
        const isOpen = open === m.id;
        return (
          <Card key={m.id} className="p-4">
            <div className="flex gap-3">
              <div className="w-28 shrink-0">
                {showing
                  ? <video key={showing.videoUrl} src={showing.videoUrl} muted loop playsInline autoPlay className={clipVideo} aria-label={`${m.name} demo: ${showing.name}`} />
                  : <div className="w-full aspect-square rounded-xl bg-surface-elevated flex items-center justify-center text-[11px] text-text-tertiary text-center px-2">No demo shown</div>}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-base font-bold text-white">{m.name}</p>
                <p className="text-xs text-text-secondary mt-0.5 break-words">
                  {chosen ? <>Chosen by you: <b className="text-white">{chosen.name || 'clip'}</b></> : auto ? <>Picked automatically: <b className="text-white">{auto.name}</b></> : 'Nothing in the library matched this lift exactly.'}
                </p>
                <div className="flex flex-wrap gap-2 mt-3">
                  <Button size="sm" onClick={() => { setOpen(isOpen ? null : m.id); setQ(isOpen ? '' : m.name.replace(/barbell\s+/i, '')); }}>{isOpen ? 'Close' : 'Change'}</Button>
                  {chosen && <Button size="sm" variant="ghost" loading={busy === 'demo' + m.id} onClick={() => onSave(m.id, null)}>Back to automatic</Button>}
                </div>
              </div>
            </div>

            {isOpen && (
              <div className="mt-4 border-t border-white/5 pt-4">
                <label className="block text-xs text-text-secondary">Search your exercise library
                  <span className="mt-1 flex items-center gap-2 rounded-xl bg-surface-elevated border border-white/10 px-3">
                    <Search className="w-4 h-4 text-text-tertiary shrink-0" aria-hidden />
                    <input autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a name, e.g. chin" className="flex-1 min-w-0 bg-transparent py-3 text-base text-white placeholder:text-text-tertiary focus:outline-none" />
                  </span>
                </label>
                {q.trim() && results.length === 0 && <p className="text-sm text-text-secondary mt-3">No clip has &quot;{q.trim()}&quot; in its name. Try one word, like &quot;row&quot;.</p>}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-3">
                  {results.map((c) => {
                    const current = showing?.videoUrl === c.videoUrl;
                    return (
                      <div key={c.videoUrl} className={`rounded-2xl border p-2 ${current ? 'border-accent' : 'border-white/10'}`}>
                        <video src={c.videoUrl} poster={c.thumbnailUrl} muted loop playsInline autoPlay preload="metadata" className={clipVideo} aria-label={c.name} />
                        <p className="text-xs font-semibold text-white mt-2 leading-snug break-words min-h-[2.5em]">{c.name}</p>
                        <Button size="sm" fullWidth className="mt-2" variant={current && chosen ? 'ghost' : undefined} disabled={current && !!chosen} loading={busy === 'demo' + m.id} onClick={() => onSave(m.id, c)}>{current && chosen ? 'In use' : 'Use this clip'}</Button>
                      </div>
                    );
                  })}
                </div>
                {results.length === 12 && <p className="text-[11px] text-text-tertiary mt-2">Showing the first 12. Type more of the name to narrow it down.</p>}
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}
