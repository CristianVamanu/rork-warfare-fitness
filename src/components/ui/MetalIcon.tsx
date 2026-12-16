'use client';

import { useId } from 'react';
import { METAL_SVG } from './metalIconSvg';

/**
 * A header icon drawn as a bevelled metal badge. The metal takes the theme's
 * accent (see .wf-metal in globals.css), so it is gold on the default themes
 * and blue, green, purple and so on elsewhere. Decorative: the button that
 * wraps it carries the label.
 */
export function MetalIcon({ kind, className = '' }: { kind: keyof typeof METAL_SVG; className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  // Static markup from our own generator, never user input.
  return <span className={`wf-metal ${className}`} dangerouslySetInnerHTML={{ __html: METAL_SVG[kind].replaceAll('__P__', `mi${id}`) }} />;
}
