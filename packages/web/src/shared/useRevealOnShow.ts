import { useEffect, useRef } from "react";

const FOCUSABLE =
  'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled])';

/** Clear sticky mobile header (demo banner + top bar) when scrolling to forms. */
export const REVEAL_SCROLL_MARGIN = "scroll-mt-28";

function focusFirstField(root: HTMLElement) {
  const field = root.querySelector<HTMLElement>(FOCUSABLE);
  field?.focus({ preventScroll: true });
}

/** Scroll an already-mounted section into view and focus its first field. */
export function revealElement(el: HTMLElement | null | undefined) {
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "start" });
  focusFirstField(el);
}

/**
 * When `active` is true (or `nonce` bumps while open), scroll the ref target
 * into view and focus the first input/select. Use for Add/Edit forms that
 * mount below the fold on phones.
 */
export function useRevealOnShow(active: boolean, nonce = 0) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!active) return;
    const el = ref.current;
    if (!el) return;
    let cancelled = false;
    const id = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (cancelled) return;
        revealElement(el);
      });
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(id);
    };
  }, [active, nonce]);
  return ref;
}
