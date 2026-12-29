'use client';

import { useEffect, useRef } from 'react';
import { startCall } from './callScript';
import s from './call.module.css';

const MISSED = ['Last Monday', 'The Monday before', '1 January'];

/** Draws the empty screens once; callScript plays the call and the chat on them. */
export function CallClient({ open, days, chooser }: { open: string[]; days: number; chooser: string }) {
  const root = useRef<HTMLElement>(null);
  const opts = useRef({ open, days, chooser });
  useEffect(() => (root.current ? startCall(root.current, opts.current) : undefined), []);

  return (
    <main ref={root} className={s.app}>
      <canvas id="cv" aria-hidden></canvas>
      <section className="s on" id="gate"><h1>You&apos;ve been ignoring someone.</h1><ul id="log">{MISSED.map((d) => <li key={d}><b>YOU</b><span>{d}</span></li>)}</ul><button type="button" className="go" id="start">See who&apos;s calling</button><p className="hint">Takes about a minute. Sound on.</p></section>
      <section className="s" id="ring"><div><h2>YOU</h2><p id="sub">One year from now</p></div><div className="pair"><button type="button" className="no" id="dec"><span className="dot"><svg viewBox="0 0 24 24"><path id="ph" d="M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.400 3 4c0-.6.4-1 1-1h3.500c.6 0 1 .4 1 1 0 1.200.2 2.400.6 3.600.1.300 0 .7-.2 1l-2.300 2.200z"/></svg></span>Decline</button><button type="button" className="yes" id="acc"><span className="dot"><svg viewBox="0 0 24 24"><use href="#ph"/></svg></span>Answer</button></div></section>
      <section className="s" id="call"><div className="top"><b>YOU</b><span id="tm">0:00</span></div><p id="cap" aria-live="polite"></p></section>
      <section className="s" id="end"><h2 id="eh"></h2><p id="ep"></p></section>
      <button type="button" id="note"><span className="av"></span><span><b>YOU</b><em id="nt">Bad signal. It&apos;s you.</em></span></button>
      <section className="s" id="msg"><header><span className="av"></span><div><b>YOU</b><small>One year from now</small></div></header><div id="feed" role="log" aria-live="polite"></div><div id="opts"></div></section>
    </main>
  );
}
