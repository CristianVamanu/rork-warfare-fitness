'use client';
import Link from 'next/link';
import { trackEvent } from '@/lib/analytics';

/** A program-page CTA: same destination as before, plus one GA4 click event saying where on the page it was. */
export function ProgramCta({ href, placement, program, className, children }: {
  href: string; placement: 'hero' | 'mid' | 'final' | 'sticky' | 'hero-male' | 'hero-female' | 'final-male' | 'final-female'; program: string; className?: string; children: React.ReactNode;
}) {
  return (
    <Link href={href} className={className} onClick={() => trackEvent('ProgramCtaClick', { placement, program })}>
      {children}
    </Link>
  );
}

/** FAQ accordion item; reports an open (not a close) to GA4. */
export function ProgramFaqItem({ q, a, program, index }: { q: string; a: string; program: string; index: number }) {
  return (
    <details
      className="group rounded-2xl border border-white/8 bg-[#141414] open:border-[#F5A623]/40 transition-colors"
      onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open) trackEvent('ProgramFaqOpen', { program, question: index + 1 }); }}
    >
      <summary className="flex justify-between items-center gap-4 cursor-pointer list-none px-5 sm:px-6 py-5">
        <span className="lx-label !text-[19px] sm:!text-[21px]">{q}</span>
        <span className="shrink-0 w-8 h-8 rounded-full border border-[#F5A623]/40 text-[#F5A623] flex items-center justify-center text-lg transition-transform group-open:rotate-45">+</span>
      </summary>
      <p className="px-5 sm:px-6 pb-5 -mt-1 text-[15px] text-[#A3A3A3] leading-relaxed">{a}</p>
    </details>
  );
}
