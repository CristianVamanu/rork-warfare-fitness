'use client';

import { useEffect, useRef } from 'react';

/**
 * Phones only (hidden from 600px up in globals.css, .sb-rail): a round fired
 * down the left edge. A muzzle flash on load, then the bullet travels with the
 * scroll and leaves a thin brand-coloured trail. Written straight to the DOM
 * each frame, so scrolling never re-renders React.
 */
export function ScrollBullet() {
  const trail = useRef<HTMLDivElement>(null), round = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const paint = () => {
      raf = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      const track = window.innerHeight - 64 - 40;
      if (trail.current) trail.current.style.transform = `scaleY(${p})`;
      if (round.current) round.current.style.transform = `translate(-50%, ${p * track}px)`;
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(paint); };
    paint();
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    return () => { window.removeEventListener('scroll', on); window.removeEventListener('resize', on); cancelAnimationFrame(raf); };
  }, []);
  return (
    <div className="sb-rail" aria-hidden>
      <div className="sb-flash" />
      <div ref={trail} className="sb-trail" />
      <div ref={round} className="sb-round">
        <Round />
      </div>
    </div>
  );
}

/** The bullet itself; also the scroll marker inside a program page's gates. */
export const Round = () => (
  <svg viewBox="0 0 12 30" width="12" height="30">
    <defs><linearGradient id="sbg" x1="0" x2="1"><stop offset="0" stopColor="#7a4a12" /><stop offset=".45" stopColor="#ffd27a" /><stop offset="1" stopColor="#b8741c" /></linearGradient></defs>
    <path d="M2 0h8v15H2z" fill="url(#sbg)" opacity=".85" />
    <path d="M2 15h8v4c0 5-2 9-4 11-2-2-4-6-4-11z" fill="url(#sbg)" />
  </svg>
);
