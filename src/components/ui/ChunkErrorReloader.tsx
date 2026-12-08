'use client';

import { useEffect } from 'react';

// Every deploy replaces .next/static with freshly content-hashed chunk
// files — the old ones are gone from disk. Anyone with the app already
// open in a tab (or navigating with a stale cached HTML shell) can end up
// asking for a chunk hash that no longer exists on the server, which
// throws a ChunkLoadError and leaves a dead/blank screen instead of
// recovering. This catches that specific failure and does a single
// automatic reload to pick up the current build — guarded by a
// sessionStorage flag so a genuinely broken deploy can't reload-loop
// someone forever.
const RELOAD_FLAG = 'wf-chunk-reload';

export function isChunkLoadError(reason: unknown): boolean {
  const msg = reason instanceof Error ? `${reason.name} ${reason.message}` : String(reason ?? '');
  // "reading 'call'" is the same stale-build failure seen from the other
  // side: the chunk file loaded, but it names a module the page's older
  // runtime does not have, so webpack calls an undefined factory. It was
  // reported as a crash on /goals instead of reloading.
  return /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Cannot read properties of undefined \(reading 'call'\)/i.test(msg);
}

/** Reloads to pick up the new build; returns false when a reload just happened
 *  and the chunk still fails (so the caller shows and reports the error).
 *  The guard is a time window, not once per session: a tab left open across
 *  two deploys needs a second reload, and used to be reported as a crash. */
export function reloadOnceForChunkError(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_FLAG) || 0);
    if (last && Date.now() - last < 20_000) return false; // just reloaded and it failed again: avoid a loop
    sessionStorage.setItem(RELOAD_FLAG, String(Date.now()));
  } catch { /* storage blocked: still try one reload */ }
  // The offline copy of this page (service worker 'app-pages' cache) can be
  // an older build's HTML that points at chunks the server no longer has.
  // On a slow connection the worker serves that copy again after its
  // timeout, so a plain reload hit the same missing chunk and was reported
  // as a crash. Drop the stale copy first; the reload then fetches the
  // current page (and the dashboard saves a fresh offline copy later).
  const reload = () => window.location.reload();
  try {
    if (typeof caches !== 'undefined' && navigator.onLine) {
      caches.open('app-pages')
        .then((c) => c.delete(window.location.href))
        .catch(() => false)
        .then(reload);
      setTimeout(reload, 1500); // never wait on the cache API for long
      return true;
    }
  } catch { /* no cache API: plain reload */ }
  reload();
  return true;
}

export function ChunkErrorReloader() {
  useEffect(() => {
    const reloadOnce = () => { reloadOnceForChunkError(); };

    const onError = (e: ErrorEvent) => { if (isChunkLoadError(e.error)) reloadOnce(); };
    const onRejection = (e: PromiseRejectionEvent) => { if (isChunkLoadError(e.reason)) reloadOnce(); };

    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  return null;
}
