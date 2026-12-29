'use client';

import { useEffect, useRef } from 'react';
import { startCall } from './callScript';
import s from './call.module.css';

const MISSED = ['Last Monday', 'The Monday before', '1 January'];
const PHONE = 'M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.400 3 4c0-.6.4-1 1-1h3.500c.6 0 1 .4 1 1 0 1.200.2 2.400.6 3.600.1.300 0 .7-.2 1l-2.300 2.200z';
const CAMERA = 'M17 10.500V7a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h12a1 1 0 001-1v-3.500l4 4v-11l-4 4z';
const SPEAKER = 'M3 9v6h4l5 5V4L7 9H3zm13.500 3A4.500 4.500 0 0014 8v8a4.500 4.500 0 002.500-4zM14 3.200v2.100a7 7 0 010 13.400v2.100a9 9 0 000-17.600z';
const Icon = ({ d, down }: { d: string; down?: boolean }) => <svg className={down ? 'down' : undefined} viewBox="0 0 24 24" aria-hidden><path d={d} /></svg>;

/** Draws the empty screens once; callScript plays the call and fills in the log. */
export function CallClient({ open, days, chooser }: { open: string[]; days: number; chooser: string }) {
  const root = useRef<HTMLElement>(null);
  const opts = useRef({ open, days, chooser });
  useEffect(() => (root.current ? startCall(root.current, opts.current) : undefined), []);

  return (
    <main ref={root} className={s.app}>
      <div id="cam" aria-hidden></div>
      <section className="s on" id="gate">
        <h1>You&apos;ve been ignoring someone.</h1>
        <ul>{MISSED.map((d) => <li key={d}><b>YOU</b><span>{d}</span></li>)}</ul>
        <p className="hint">Turn your volume up. He talks.</p>
        <button type="button" className="go" id="start">See who&apos;s calling</button>
        <button type="button" className="quiet" id="skip">I can&apos;t talk right now</button>
      </section>
      <section className="s" id="ring">
        <div className="who">YOU</div>
        <p className="sub" id="ringline">One year from now</p>
        <div className="pair">
          <button type="button" className="no" id="decline"><span className="dot"><Icon d={PHONE} down /></span>Decline</button>
          <button type="button" className="yes" id="answer"><span className="dot"><Icon d={CAMERA} /></span>Answer</button>
        </div>
      </section>
      <section className="s" id="conn">
        <div id="dial"><svg viewBox="0 0 210 210" aria-hidden><circle cx="105" cy="105" r="98" /><circle id="arc" cx="105" cy="105" r="98" /></svg><div id="num"></div></div>
        <div className="who">YOU</div>
        <p id="connline"></p>
      </section>
      <section className="s" id="call">
        <div className="top"><b>YOU</b><span id="timer">0:00</span></div>
        <div>
          <p id="cap" aria-live="polite"></p>
          <div id="ask"></div>
          <div className="bar">
            <button type="button" id="sound" aria-pressed="true" aria-label="Sound"><Icon d={SPEAKER} /></button>
            <button type="button" id="captions" aria-pressed="true" aria-label="Captions">CC</button>
            <button type="button" className="x" id="hangup" aria-label="Hang up"><Icon d={PHONE} down /></button>
          </div>
        </div>
      </section>
      <section className="s" id="end">
        <h2 id="endtitle"></h2>
        <p id="endline" aria-live="polite"></p>
        <button type="button" className="go" id="callback">Call back</button>
      </section>
      <section className="s" id="log"><div className="in"><div className="sheet" id="sheet"></div></div></section>
    </main>
  );
}
