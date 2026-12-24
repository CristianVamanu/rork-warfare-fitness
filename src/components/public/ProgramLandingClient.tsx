'use client';
import Link from 'next/link';
import { trackEvent } from '@/lib/analytics';

/** A program-page CTA: same destination as before, plus one GA4 click event saying where on the page it was. */
export function ProgramCta({ href, placement, program, className, children }: {
  href: string; placement: 'sticky' | 'sticky-male' | 'sticky-female'; program: string; className?: string; children: React.ReactNode;
}) {
  return (
    <Link href={href} className={className} onClick={() => trackEvent('ProgramCtaClick', { placement, program })}>
      {children}
    </Link>
  );
}
