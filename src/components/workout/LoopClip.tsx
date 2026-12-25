'use client';
import { useEffect, useRef } from 'react';

/**
 * A muted demo clip that really loops on iPhone. React does not write the
 * `muted` attribute into the element, and iOS Safari only autoplays video it
 * can see is muted — so the thumbnail sat on its first frame. Mute it on the
 * element itself, call play(), and if the browser still refuses (Low Power
 * Mode blocks autoplay) try again on the first touch anywhere on the page.
 */
export function LoopClip({ src, poster, className, onFail }: { src: string; poster?: string; className?: string; onFail?: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current; if (!v) return;
    v.muted = true; v.defaultMuted = true; v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
    const go = () => { v.play().catch(() => {}); };
    go();
    const retry = () => { if (v.paused) go(); };
    v.addEventListener('canplay', retry);
    document.addEventListener('touchstart', retry, { passive: true });
    document.addEventListener('visibilitychange', retry);
    return () => { v.removeEventListener('canplay', retry); document.removeEventListener('touchstart', retry); document.removeEventListener('visibilitychange', retry); };
  }, [src]);
  return <video ref={ref} src={src} muted loop autoPlay playsInline preload="auto" poster={poster} onError={onFail} className={className} />;
}
