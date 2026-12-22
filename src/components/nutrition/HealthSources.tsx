import { BookOpen, ChevronDown, ExternalLink } from 'lucide-react';
import { HEALTH_DISCLAIMER, HEALTH_SOURCES } from '@/lib/healthSources';

/** "Where these numbers come from": the studies behind the targets, one tap from the targets. */
export function HealthSources({ className = '', id }: { className?: string; id?: string }) {
  return (
    <details id={id} className={`group rounded-2xl border border-white/10 bg-surface text-left ${className}`}>
      <summary className="flex items-center gap-3 px-4 min-h-[52px] cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <BookOpen className="w-4 h-4 text-accent flex-shrink-0" aria-hidden />
        <span className="flex-1 text-sm font-bold text-white">Where these numbers come from</span>
        <ChevronDown className="w-4 h-4 text-text-secondary transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="px-4 pb-4 space-y-4 border-t border-white/8 pt-4">
        {HEALTH_SOURCES.map((s) => (
          <div key={s.title}>
            <h3 className="text-[13px] font-bold text-white">{s.title}</h3>
            <p className="text-xs text-text-secondary leading-relaxed mt-1">{s.text}</p>
            <ul className="mt-1">
              {s.links.map((l) => (
                <li key={l.url}>
                  <a href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-start gap-1.5 py-1.5 text-xs font-semibold text-accent underline underline-offset-2">
                    {l.label}<ExternalLink className="w-3 h-3 mt-0.5 flex-shrink-0" aria-hidden /><span className="sr-only">(opens in a new window)</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <p className="text-xs text-text-secondary leading-relaxed border-t border-white/8 pt-3">{HEALTH_DISCLAIMER}</p>
      </div>
    </details>
  );
}
