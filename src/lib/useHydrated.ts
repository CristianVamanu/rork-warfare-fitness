'use client';
import { useEffect, useState } from 'react';

/**
 * False in the server HTML and until this page's script is running.
 *
 * A form drawn by the server is live before its script is: pressed then, the
 * browser submits it itself, as a GET to the same address, with every field
 * (password included) in the URL. A submit button disabled until this is true
 * cannot be pressed, and a form whose only submit button is disabled is not
 * submitted by the Enter key either.
 */
export function useHydrated(): boolean {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  return hydrated;
}
