/** A clock that stands still while the tab is hidden, so voice, captions and pictures stay in step. */
export interface CallClock {
  now: () => number;
  after: (ms: number, f: () => void) => number;
  every: (ms: number, f: () => void) => number;
  clear: (id?: number) => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
}

export function createClock(): CallClock {
  const tasks = new Map<number, { at: number; every?: number; f: () => void }>();
  let id = 0, base = 0, since = performance.now(), running = true;
  let timer: ReturnType<typeof setInterval> | undefined;
  const now = () => (running ? base + performance.now() - since : base);
  const tick = () => {
    const t = now();
    for (const [key, task] of [...tasks]) {
      if (task.at > t || !tasks.has(key)) continue;
      if (task.every) task.at = t + task.every; else tasks.delete(key);
      task.f();
    }
  };
  const start = () => { clearInterval(timer); timer = setInterval(tick, 20); };
  start();
  return {
    now,
    after: (ms, f) => { tasks.set(++id, { at: now() + ms, f }); return id; },
    every: (ms, f) => { tasks.set(++id, { at: now() + ms, every: ms, f }); return id; },
    clear: (key) => { if (key !== undefined) tasks.delete(key); },
    pause: () => { if (!running) return; base = now(); running = false; clearInterval(timer); },
    resume: () => { if (running) return; since = performance.now(); running = true; start(); },
    stop: () => { clearInterval(timer); tasks.clear(); },
  };
}
