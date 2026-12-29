'use client';

import { GooglePlayBadge } from '@/components/ui/GooglePlayBadge';
import { PLAY_STORE_URL, androidStoreUrl } from '@/lib/storeLinks';
import { useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Apple, Smartphone, Monitor, Share, MoreVertical, PlusSquare,
  ArrowRight, Menu, X as XIcon, Download, ChevronLeft,
} from 'lucide-react';
import { getSystemConfig } from '@/lib/firestore';
import { useAuth } from '@/contexts/AuthContext';

const NAV_LINKS = [
  { href: '/', label: 'Home' },
  { href: '/#programs', label: 'Programs' },
  { href: '/download', label: 'Download App' },
];

const B = ({ children }: { children: React.ReactNode }) => <strong className="text-white">{children}</strong>;

const PLATFORMS = [
  {
    id: 'ios', icon: Apple, label: 'iPhone', short: 'iPhone',
    steps: [
      { icon: null, text: <>Open <B>warfarefitness.com</B> in <B>Safari</B>.</> },
      { icon: Share, text: <>Tap the <B>Share</B> button. Can&apos;t see it? Tap the <B>three dots</B> first.</> },
      { icon: PlusSquare, text: <>Scroll down and tap <B>Add to Home Screen</B>, then <B>Add</B>.</> },
      { icon: null, text: <>Open Warfare Fitness from your Home Screen and <B>log in</B>.</> },
    ],
  },
  {
    // Shown only if the Google Play listing is ever switched off.
    id: 'android', icon: Smartphone, label: 'Android', short: 'Android phone',
    steps: [
      { icon: null, text: <>Open <B>warfarefitness.com</B> in <B>Chrome</B>.</> },
      { icon: MoreVertical, text: <>Tap the <B>three dots</B> in the top right.</> },
      { icon: null, text: <>Tap <B>Install app</B> or <B>Add to Home screen</B>.</> },
      { icon: null, text: <>Open Warfare Fitness from your Home Screen and <B>log in</B>.</> },
    ],
  },
  {
    id: 'desktop', icon: Monitor, label: 'Computer', short: 'computer',
    steps: [
      { icon: null, text: <>Open <B>warfarefitness.com</B> in <B>Chrome</B> or <B>Edge</B>.</> },
      { icon: Download, text: <>Click the <B>install icon</B> at the right of the address bar.</> },
      { icon: null, text: <>Click <B>Install</B>. The app opens in its own window.</> },
    ],
  },
];

/** The visitor's own device, so they see one set of steps and it is theirs. */
function deviceId(): string {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  return /Android/i.test(ua) ? 'android' : 'desktop';
}
const noWatch = () => () => {};

export default function DownloadClient({
  initialAppName,
}: {
  initialAppName: string;
}) {
  const [appName, setAppName] = useState(initialAppName);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const device = useSyncExternalStore(noWatch, deviceId, () => 'ios');
  const active = PLATFORMS.find((p) => p.id === (picked ?? device)) ?? PLATFORMS[0];
  // Store listings from Settings; the steps above are the route for a
  // device without a listing yet.
  const [storeUrls, setStoreUrls] = useState<{ android: string; ios: string }>({ android: PLAY_STORE_URL, ios: '' });
  // A signed-in member reaches this page from Profile → "Install the app".
  // It lives outside the app shell (no bottom nav, no header back button),
  // so without this they had no way back except the browser's own control.
  const { user } = useAuth();

  useEffect(() => {
    getSystemConfig().then((cfg) => {
      if (cfg?.appName) setAppName(cfg.appName as string);
      setStoreUrls({ android: androidStoreUrl(cfg?.androidAppUrl), ios: ((cfg?.iosAppUrl as string) || '').trim() });
    }).catch(() => {});
  }, []);

  const intro = active.id === 'ios' && !storeUrls.ios
    ? 'We are not on the App Store yet. Add it from Safari instead: four taps, and it opens full screen like any other app.'
    : active.id === 'android' && storeUrls.android ? 'It is on Google Play.' : 'It installs straight from your browser.';

  return (
    <div className="min-h-screen bg-background overflow-x-hidden relative">
      {user && (
        <div className="sticky top-0 z-30 bg-background/90 backdrop-blur-xl border-b border-white/8">
          <div className="max-w-6xl mx-auto px-4 h-12 flex items-center">
            <Link href="/profile" className="inline-flex items-center gap-1 text-sm font-semibold text-accent hover:text-white transition-colors">
              <ChevronLeft className="w-4 h-4" /> Back to Profile
            </Link>
          </div>
        </div>
      )}
      {/* Header */}
      <header className="relative z-20 border-b border-white/8">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo-wf.webp" alt={appName} width={920} height={155} className="w-auto" style={{ height: 26 }} />
          </Link>

          <nav className="hidden md:flex items-center gap-6">
            {NAV_LINKS.map((l) => (
              <Link key={l.href} href={l.href} className="text-sm font-medium text-text-secondary hover:text-white transition-colors">
                {l.label}
              </Link>
            ))}
            <Link href="/">
              <button className="px-4 py-2 rounded-xl bg-accent text-black text-sm font-bold flex items-center gap-1.5 hover:brightness-110 transition-all">
                Get Started <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </Link>
          </nav>

          <button className="md:hidden text-white" onClick={() => setMobileMenuOpen((v) => !v)}>
            {mobileMenuOpen ? <XIcon className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>

        {mobileMenuOpen && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="md:hidden border-t border-white/8 px-4 py-3 space-y-3">
            {NAV_LINKS.map((l) => (
              <Link key={l.href} href={l.href} className="block text-sm font-medium text-text-secondary" onClick={() => setMobileMenuOpen(false)}>
                {l.label}
              </Link>
            ))}
          </motion.div>
        )}
      </header>

      {/* Hero */}
      <section className="relative">
        <div className="orb-drift pointer-events-none absolute rounded-full blur-3xl -top-16 left-1/2 -translate-x-1/2 w-[420px] h-[420px] bg-accent/10" aria-hidden="true" />
        <div className="max-w-3xl mx-auto px-4 pt-14 pb-10 text-center relative">
          <h1 className="text-4xl sm:text-5xl font-black text-white leading-[1.08] mb-3">
            Get <span className="text-accent">{appName}</span> on your {active.short}
          </h1>
          <p className="text-base text-text-secondary leading-relaxed mb-7 max-w-lg mx-auto">{intro}</p>

          <div className="inline-flex items-center gap-1 p-1 rounded-full border border-white/10 bg-surface mb-7" role="group" aria-label="Your device">
            {PLATFORMS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={active.id === p.id}
                onClick={() => setPicked(p.id)}
                className={`flex items-center gap-1.5 px-3.5 py-2.5 rounded-full text-[13px] font-bold transition-colors ${
                  active.id === p.id ? 'bg-accent text-black' : 'text-text-secondary hover:text-white'
                }`}
              >
                <p.icon className="w-4 h-4" /> {p.label}
              </button>
            ))}
          </div>

          <div id="how-to-install" className="max-w-md mx-auto text-left rounded-2xl border border-white/10 bg-surface p-5">
            {active.id === 'android' && storeUrls.android ? (
              <div className="text-center py-3">
                <div className="flex justify-center"><GooglePlayBadge href={storeUrls.android} height={72} /></div>
                <p className="text-sm text-text-secondary mt-3">Install it, open it and log in with your email.</p>
              </div>
            ) : active.id === 'ios' && storeUrls.ios ? (
              <div className="text-center py-3">
                <a href={storeUrls.ios} target="_blank" rel="noopener noreferrer" className="inline-block px-5 py-3 rounded-xl bg-accent text-black text-base font-bold">Download on the App Store</a>
                <p className="text-sm text-text-secondary mt-3">Install it, open it and log in with your email.</p>
              </div>
            ) : (
              <ol className="space-y-5">
                {active.steps.map((step, i) => (
                  <li key={i} className="flex items-start gap-3.5">
                    <span className="w-8 h-8 rounded-full bg-accent text-black flex items-center justify-center text-sm font-black flex-shrink-0">{i + 1}</span>
                    <p className="flex-1 text-base text-text-secondary leading-relaxed pt-0.5">
                      {step.text}
                      {step.icon && <step.icon className="inline-block w-5 h-5 text-accent ml-1.5 align-text-bottom" aria-hidden />}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="max-w-3xl mx-auto px-4 py-16 text-center">
        <h2 className="text-2xl sm:text-3xl font-black text-white mb-3">Ready to get started?</h2>
        <p className="text-sm text-text-secondary mb-7 max-w-md mx-auto">
          Create your account, get matched to a program, and install {appName} in under a minute.
        </p>
        <Link href="/">
          <button className="px-6 py-3.5 rounded-2xl bg-accent text-black text-base font-bold inline-flex items-center gap-2 hover:brightness-110 transition-all shadow-glow-sm">
            Get Started Free <ArrowRight className="w-4 h-4" />
          </button>
        </Link>
      </section>

      <footer className="border-t border-white/8 py-8">
        <div className="max-w-6xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-text-tertiary">
          <span>© {new Date().getFullYear()} {appName}</span>
          <div className="flex items-center gap-4">
            <Link href="/" className="hover:text-white transition-colors">Home</Link>
            <Link href="/terms" className="hover:text-white transition-colors">Terms</Link>
            <Link href="/privacy" className="hover:text-white transition-colors">Privacy</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
