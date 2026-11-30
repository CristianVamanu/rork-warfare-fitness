'use client';

import { useEffect, useState } from 'react';

/** Christmas decorations run 1–26 December, by the member's own clock. */
export function isChristmasSeason(d = new Date()): boolean {
  return d.getMonth() === 11 && d.getDate() <= 26;
}

/** False on the server and first paint (no hydration mismatch), then the real answer. */
export function useChristmas(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => { setOn(isChristmasSeason()); }, []);
  return on;
}
