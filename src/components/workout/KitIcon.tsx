import type { Kit } from '@/lib/kit';

const SHAPES = {
  kettlebell: <><path d="M8.2 9.2 7 5.6A2.6 2.6 0 0 1 9.5 2.2h5A2.6 2.6 0 0 1 17 5.6l-1.2 3.6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /><path d="M12 8.2a7 7 0 0 1 5 11.9c-.9.9-1.7 1.4-2.7 1.4H9.7c-1 0-1.8-.5-2.7-1.4a7 7 0 0 1 5-11.9z" /></>,
  dumbbell: <g transform="rotate(-35 12 12)"><rect x="8" y="10.8" width="8" height="2.4" /><rect x="4.6" y="6.5" width="3.6" height="11" rx="1.2" /><rect x="15.8" y="6.5" width="3.6" height="11" rx="1.2" /><rect x="1.8" y="8.6" width="2.4" height="6.8" rx="1" /><rect x="19.8" y="8.6" width="2.4" height="6.8" rx="1" /></g>,
  barbell: <><rect x=".6" y="11" width="22.8" height="2" rx="1" /><rect x="3" y="5" width="2.8" height="14" rx="1.1" /><rect x="6.5" y="7.6" width="2" height="8.8" rx=".9" /><rect x="18.2" y="5" width="2.8" height="14" rx="1.1" /><rect x="15.5" y="7.6" width="2" height="8.8" rx=".9" /></>,
  cable: <><path fillRule="evenodd" d="M12 1.4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zm0 2.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8z" /><path d="M12 9v5.4" stroke="currentColor" strokeWidth="1.8" /><path d="M2.2 20.4 5 15.2h14l2.8 5.2" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" /></>,
  machine: <><rect x="5" y="1.6" width="14" height="2.2" rx="1.1" /><rect x="5" y="3" width="1.9" height="18.6" /><rect x="17.1" y="3" width="1.9" height="18.6" /><rect x="3.4" y="20.4" width="17.2" height="2.2" rx="1.1" /><path d="M12 3v7" stroke="currentColor" strokeWidth="1.5" /><rect x="8.2" y="9.6" width="7.6" height="2.4" rx=".7" /><rect x="8.2" y="12.8" width="7.6" height="2.4" rx=".7" /><rect x="8.2" y="16" width="7.6" height="2.4" rx=".7" /></>,
  band: <path d="M4.4 12c0-6.6 4-9 7.6-9s7.6 2.4 7.6 9-4 9-7.6 9-7.6-2.4-7.6-9zM8 12c0 4 1.8 5.6 4 5.6s4-1.6 4-5.6-1.8-5.6-4-5.6S8 8 8 12z" fillRule="evenodd" />,
  straps: <><path d="M12 1.6v4M12 5.6 6.4 16M12 5.6 17.6 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><path d="M6.4 15.5 3.2 21h6.4zM17.6 15.5 14.4 21h6.4z" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" /></>,
  body: <><circle cx="12" cy="4.2" r="2.7" /><path d="M4.4 9.4c2.4-.9 4.9-1.3 7.6-1.3s5.2.4 7.6 1.3M12 9v6m0-.4-3.2 7M12 14.6l3.2 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></>,
} satisfies Record<Kit, React.ReactNode>;

export function KitIcon({ kit }: { kit: Kit }) {
  return <svg viewBox="0 0 24 24" fill="currentColor" data-kit={kit} aria-hidden>{SHAPES[kit]}</svg>;
}
