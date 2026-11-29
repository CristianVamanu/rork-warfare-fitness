'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion, AnimatePresence } from 'framer-motion';
import { badgeSrc } from '@/lib/strength/client';

export interface AwardData { lift: string; rank: number; rankName: string; score: number; prevScore: number | null; first: boolean; nextLine: string | null }

/**
 * The award moment: shown once, full screen, when a member earns a rank.
 * The badge flips in over turning light rays, sparks fly out, then the rank
 * name lands and the rating counts up. With reduced motion switched on in the
 * phone's settings it simply fades in.
 */
export function RankAward({ award, onClose }: { award: AwardData | null; onClose: () => void }) {
  const reduce = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  const [shown, setShown] = useState(0);
  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    if (!award) return;
    try { navigator.vibrate?.([30, 60, 30, 60, 90]); } catch { /* not supported */ }
    const from = award.prevScore ?? 0, to = award.score;
    if (reduce) { setShown(to); return; }
    setShown(from);
    const start = performance.now() + 900, dur = 1100;
    let raf = 0;
    const tick = (t: number) => { const p = Math.min(1, Math.max(0, (t - start) / dur)); setShown(Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3)))); if (p < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('keydown', onKey); };
  }, [award, reduce, onClose]);

  if (!mounted) return null;
  const sparks = Array.from({ length: 18 }, (_, i) => ({ a: (i / 18) * Math.PI * 2 + (i % 2) * 0.2, d: 150 + (i % 3) * 46, s: 5 + (i % 3) * 3 }));
  return createPortal(
    <AnimatePresence>
      {award && (
        <motion.div key="award" role="dialog" aria-modal="true" aria-label={`${award.rankName} rank earned in ${award.lift}`} className="wf-award wf-dark" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} onClick={onClose}>
          {!reduce && <motion.div className="wf-award-rays" aria-hidden initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1, rotate: 360 }} transition={{ opacity: { delay: 0.25, duration: 0.6 }, scale: { delay: 0.25, duration: 0.8 }, rotate: { duration: 26, repeat: Infinity, ease: 'linear' } }} />}
          <div className="wf-award-glow" aria-hidden />
          <div className="wf-award-stage">
            <motion.p className="wf-award-kicker" initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduce ? 0 : 0.15 }}>{award.first ? 'Rank earned' : 'New rank unlocked'}</motion.p>
            <div className="wf-award-badge">
              {!reduce && sparks.map((s, i) => (
                <motion.i key={i} aria-hidden style={{ width: s.s, height: s.s }} initial={{ x: 0, y: 0, opacity: 0, scale: 0 }} animate={{ x: Math.cos(s.a) * s.d, y: Math.sin(s.a) * s.d, opacity: [0, 1, 0], scale: [0, 1, 0.4] }} transition={{ delay: 0.55 + (i % 4) * 0.03, duration: 1.1, ease: 'easeOut' }} />
              ))}
              <motion.img src={badgeSrc(award.rank)} alt={`${award.rankName} badge`} width={260} height={260} draggable={false}
                initial={reduce ? { opacity: 0 } : { scale: 0, rotateY: -200, opacity: 0 }} animate={reduce ? { opacity: 1 } : { scale: [0, 1.18, 1], rotateY: 0, opacity: 1 }}
                transition={reduce ? { duration: 0.3 } : { delay: 0.3, duration: 0.95, times: [0, 0.7, 1], ease: [0.2, 0.9, 0.3, 1] }} />
              {!reduce && <motion.span className="wf-award-shine" aria-hidden initial={{ x: '-160%' }} animate={{ x: '160%' }} transition={{ delay: 1.25, duration: 0.8, ease: 'easeInOut' }} />}
            </div>
            <motion.h2 className="wf-award-rank" initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 1.6, letterSpacing: '0.3em' }} animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1, letterSpacing: '0.01em' }} transition={{ delay: reduce ? 0.1 : 1.0, duration: 0.45, ease: 'easeOut' }}>{award.rankName}</motion.h2>
            <motion.p className="wf-award-lift" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: reduce ? 0.1 : 1.2 }}>{award.lift}</motion.p>
            <motion.p className="wf-award-score" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduce ? 0.1 : 1.3 }} aria-label={`Rating ${award.score} of 1000`}>
              <b>{shown}</b><span> / 1000</span>
            </motion.p>
            {award.nextLine && <motion.p className="wf-award-next" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: reduce ? 0.1 : 1.9 }}>{award.nextLine}</motion.p>}
            <motion.button type="button" className="wf-award-btn" autoFocus initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduce ? 0.2 : 2.1 }} onClick={(e) => { e.stopPropagation(); onClose(); }}>Continue</motion.button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
