'use client';

import { useEffect, useState } from 'react';

/** Christmas decorations run 1–26 December, by the member's own clock. */
export function isChristmasSeason(d = new Date()): boolean {
  return d.getMonth() === 11 && d.getDate() <= 26;
}

/** False on the server and first paint (no hydration mismatch), then the real answer. */
export function useChristmas(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    // Preview before the season: open any app page with ?xmas=1 (stays on
    // for that browser until ?xmas=0).
    let preview = false;
    try {
      const q = new URLSearchParams(window.location.search).get('xmas');
      if (q === '1') localStorage.setItem('wf:xmas', '1');
      if (q === '0') localStorage.removeItem('wf:xmas');
      preview = localStorage.getItem('wf:xmas') === '1';
    } catch { /* storage off */ }
    setOn(preview || isChristmasSeason());
  }, []);
  return on;
}
