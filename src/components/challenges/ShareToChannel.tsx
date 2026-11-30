'use client';

/**
 * "Post to the challenges channel": a photo or clip, a line of your own,
 * and the challenge card goes with it. Used after a finished day.
 */
import { useState } from 'react';
import toast from 'react-hot-toast';
import { Send } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { MediaPicker } from '@/components/community/MediaPicker';
import { PrintedPack } from './PrintedPack';
import type { PackPrint } from '@/lib/challengePack';
import type { PostMedia } from '@/types';

export function ShareToChannel({ open, onClose, print, title, line, onShare }: {
  open: boolean; onClose: () => void; print: PackPrint; title: string; line: string;
  onShare: (input: { note: string; media: PostMedia[] }) => Promise<unknown>;
}) {
  const [note, setNote] = useState('');
  const [media, setMedia] = useState<PostMedia[]>([]);
  const [busy, setBusy] = useState(false);
  const post = async () => {
    setBusy(true);
    try { await onShare({ note, media }); toast.success('Posted to the challenges channel'); setNote(''); setMedia([]); onClose(); }
    catch (e) { toast.error((e as Error).message || 'Could not post'); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Post to the community"
      footer={<div className="flex gap-2"><Button variant="secondary" fullWidth onClick={onClose}>Not now</Button><Button fullWidth onClick={post} loading={busy}><Send className="w-4 h-4" /> Post</Button></div>}>
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/30 p-3">
          <PrintedPack print={print} w={64} sheen={false} />
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">Challenge</p>
            <p className="text-sm font-bold text-white truncate">{title}</p>
            <p className="text-2xl font-black italic text-white leading-tight">{line}</p>
          </div>
        </div>
        <div>
          <label className="text-xs text-text-secondary mb-1.5 block">Photo or clip (optional)</label>
          <MediaPicker value={media} onChange={setMedia} max={4} label="Add a photo or clip" />
        </div>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} placeholder="Say something to the squad…"
          className="w-full bg-surface-elevated border border-white/8 rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-text-tertiary resize-none" />
      </div>
    </Modal>
  );
}
