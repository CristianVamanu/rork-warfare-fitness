'use client';

import Link from 'next/link';

/**
 * The brand at the top of every auth screen: WARFARE, with FITNESS under it.
 * Lettering only; the owner chose it without the W mark.
 *
 * The two words are cut from the one logo file the rest of the site uses
 * (public/brand/logo-wf.webp), stacked instead of side by side, so the
 * lettering is the real logo and can never be misspelled or drift from it.
 * Static images: 24 KB between them, nothing to animate.
 *
 * `title` is the page's own heading ("Reset Password"). On the sign-in page
 * the logo already says the app's name, so the heading is kept for screen
 * readers only.
 */
export function AuthLogoMark({
  title,
  subtitle,
  logoIsTitle = false,
}: {
  title: string;
  subtitle?: string;
  /** The page heading is the app's name, which the logo already shows. */
  logoIsTitle?: boolean;
  /** Accepted so callers of the older mark can switch without edits. */
  eager?: boolean;
}) {
  return (
    <Link href="/" className="auth-brand flex flex-col items-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/wf-word-warfare.webp" alt="Warfare" width={551} height={66} className="w-[264px] max-w-[78vw] h-auto drop-shadow-[0_3px_12px_rgba(0,0,0,0.9)]" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/wf-word-fitness.webp" alt="Fitness" width={467} height={46} className="mt-3 w-[224px] max-w-[66vw] h-auto drop-shadow-[0_3px_12px_rgba(0,0,0,0.9)]" />
      {logoIsTitle
        ? <h1 className="sr-only">{title}</h1>
        : <h1 className="mt-5 text-[22px] font-black text-white tracking-tight text-center [text-shadow:0_2px_14px_rgba(0,0,0,0.9)]">{title}</h1>}
      {subtitle && (
        <p className={`${logoIsTitle ? 'mt-6 text-[11.5px] font-semibold uppercase tracking-[0.3em] text-white/85' : 'mt-1 text-sm text-white/75'} text-center [text-shadow:0_1px_10px_rgba(0,0,0,0.9)]`}>{subtitle}</p>
      )}
    </Link>
  );
}
