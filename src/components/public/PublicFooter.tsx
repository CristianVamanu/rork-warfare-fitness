import Link from 'next/link';
import { OperatorLine } from '@/components/ui/OperatorLine';

/** Shared footer for the public pages — mirrors the landing page's own. */
export function PublicFooter({ appName = 'Warfare Fitness', flush = false }: {
  appName?: string;
  /** Join the footer straight onto the section above: no gap and no line. */
  flush?: boolean;
}) {
  return (
    <footer className={flush ? 'bg-black' : 'border-t border-white/10 mt-10'}>
      <div className="max-w-5xl mx-auto px-5 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
        <div>
          <p className="text-xs text-text-tertiary">© {new Date().getFullYear()} {appName}</p>
          <OperatorLine className="mt-1" />
        </div>
        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
          <Link href="/programs" className="text-xs text-text-tertiary hover:text-white transition-colors">Programs</Link>
          <Link href="/challenges" className="text-xs text-text-tertiary hover:text-white transition-colors">Challenges</Link>
          <Link href="/trainers" className="text-xs text-text-tertiary hover:text-white transition-colors">For Trainers</Link>
          <Link href="/privacy" className="text-xs text-text-tertiary hover:text-white transition-colors">Privacy</Link>
          <Link href="/terms" className="text-xs text-text-tertiary hover:text-white transition-colors">Terms</Link>
          <a href="/demo3d/LICENSE.txt" className="text-xs text-text-tertiary hover:text-white transition-colors">Licences</a>
        </div>
      </div>
    </footer>
  );
}
