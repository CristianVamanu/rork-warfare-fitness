'use client';

import { lockScroll } from '@/lib/scrollLock';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  /** A line under the title, and a tile before it. */
  subtitle?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  /**
   * Actions pinned below the scrolling body (Cancel / Submit and friends).
   * Optional — a modal that passes its buttons as part of `children` still
   * works exactly as before. Worth using on any form long enough to scroll:
   * inside the body, the submit button sits at the far end of the scroll and
   * on a phone is easy to mistake for cut-off page content.
   */
  footer?: React.ReactNode;
  /**
   * Whether tapping the dimmed backdrop closes the modal. Default true. Set
   * false for content the user should finish or deliberately dismiss (e.g.
   * a welcome video), where a stray tap anywhere on a phone screen would
   * otherwise skip it — the X button and Escape still work.
   */
  dismissOnOverlay?: boolean;
}

const FOCUSABLE = 'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function Modal({ open, onClose, title, subtitle, icon, children, className, footer, dismissOnOverlay = true }: ModalProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  // Where focus was before the modal opened, so closing puts it back —
  // otherwise a keyboard or screen-reader user is dropped at the top of
  // the document every time a dialog closes.
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  // Callers almost always pass an inline arrow for onClose, so its identity
  // changes on every render. The focus effect below must NOT depend on it —
  // it did at first, and every keystroke in a modal's input re-ran the
  // effect, which re-focused "the first focusable element in the panel":
  // the header's X button. Typing a password one character at a time,
  // reported live. Read the latest onClose through a ref instead.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // Rendered into document.body, not where the caller sits. `position:
  // fixed` is measured against the nearest ancestor with a transform or
  // filter, and the landing page has those (reveal animations, the
  // backdrop). Opened from inside one, the panel was fixed to that
  // ancestor instead of the screen: its header, with the close button,
  // started above the visible area and only appeared once the page was
  // pinched out. The body has no transform, so from there fixed means
  // the viewport, which is what a dialog needs.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  // Counted, shared lock: see lib/scrollLock for why this must never be
  // left on by a dialog and a drawer closing in the wrong order.
  useEffect(() => {
    if (!open) return;
    return lockScroll();
  }, [open]);

  // This component is the ONLY dialog primitive in the app, and until now it
  // had no dialog semantics at all: no role, no Escape, focus left wherever
  // it was underneath, and Tab walked straight out of the panel into the
  // page behind the overlay. Fixing it here fixes every modal in the app.
  useEffect(() => {
    if (!open) return;
    restoreFocusRef.current = document.activeElement as HTMLElement | null;

    // Move focus in on the next frame — the panel is animating in and its
    // children mount with it.
    const raf = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      // Prefer the first focusable inside the CONTENT (an input, a primary
      // button) over the header's close button — landing on "X" is the
      // least useful place focus can start, and on mobile it visibly
      // highlights the wrong control.
      const body = panel.querySelector<HTMLElement>('[data-modal-body]');
      const first = body?.querySelector<HTMLElement>(FOCUSABLE) ?? panel.querySelector<HTMLElement>(FOCUSABLE);
      (first ?? panel).focus();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panelRef.current) return;
      const nodes = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE))
        .filter((n) => n.offsetParent !== null);
      if (nodes.length === 0) { e.preventDefault(); return; }
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === panelRef.current)) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault(); first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKeyDown);
      restoreFocusRef.current?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={dismissOnOverlay ? onClose : undefined}
            style={{ backgroundColor: 'var(--overlay)' }}
            // No backdrop-filter here. Blurring a full-screen layer whose
            // opacity is animating, over the app background's own
            // filter:blur orbs, makes iOS Safari (and the installed PWA)
            // re-composite the whole screen each frame — seen live as the
            // page flashing on and off while a modal opened or closed and
            // the page behind it re-rendered. The tint alone reads the
            // same and costs nothing.
            className="fixed inset-0 z-50"
            aria-hidden="true"
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
            tabIndex={-1}
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            // dvh, not vh. On iOS Safari `vh` measures the LARGE viewport —
            // the one you'd have if the URL bar and bottom toolbar weren't
            // there — so `top-[5vh] max-h-[90vh]` put the bottom of this
            // panel underneath Safari's own chrome. On a long form that is
            // exactly where the submit button lives, and it read as a
            // broken, half-cut modal with the page showing through beneath
            // it. The Tailwind vh classes stay as the fallback for browsers
            // without dvh support, which drop these two declarations.
            style={{ top: '4dvh', maxHeight: '92dvh' }}
            className={cn(
              'fixed inset-x-4 top-[5vh] z-50 max-w-lg mx-auto wf-set-active rounded-[26px] flex flex-col outline-none overflow-hidden',
              'max-h-[90vh]',
              className
            )}
          >
            <div className="flex items-center justify-between px-5 pt-5 pb-2 flex-shrink-0">
              {icon && <span className="mr-3.5 flex-shrink-0">{icon}</span>}
              {title && (
                <div className="min-w-0">
                  <h2 id={titleId} className="text-[20px] font-extrabold text-white">{title}</h2>
                  {subtitle && <p className="text-[15px] leading-snug text-text-secondary">{subtitle}</p>}
                </div>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="ml-auto flex-shrink-0 w-9 h-9 rounded-full wf-round flex items-center justify-center hover:text-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div data-modal-body className="p-5 overflow-y-auto flex-1 overscroll-contain">{children}</div>
            {footer && (
              // flex-shrink-0 so it always keeps its height and the body
              // gives way instead — the actions must never be the thing that
              // gets squeezed out of a short viewport.
              <div
                className="flex-shrink-0 p-4 pt-2"
                style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
              >
                {footer}
              </div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
}
