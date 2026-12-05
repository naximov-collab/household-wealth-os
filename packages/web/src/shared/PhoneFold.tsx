/**
 * Secondary detail that a phone screen folds away. On md+ the children render
 * as they always did; under 768px they sit behind one tappable row so long
 * pages lead with the answer and keep the detail one tap away.
 */

import { useEffect, useState, type ReactNode } from "react";

const PHONE_QUERY = "(max-width: 767.98px)";

function useIsPhone(): boolean {
  const [phone, setPhone] = useState(
    () => typeof window !== "undefined" && window.matchMedia(PHONE_QUERY).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(PHONE_QUERY);
    const onChange = () => setPhone(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return phone;
}

export function PhoneFold({
  title,
  hint,
  children,
}: {
  /** Row label, e.g. "Contribution and allocation". */
  title: string;
  /** Short line under the label saying what is inside. */
  hint?: string;
  children: ReactNode;
}) {
  const phone = useIsPhone();
  if (!phone) return <>{children}</>;
  return (
    <details className="group mb-4">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3.5 py-2 shadow-[var(--shadow-card)] [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-[var(--color-ink)]">{title}</span>
          {hint ? (
            <span className="block text-xs text-[var(--color-muted)]">{hint}</span>
          ) : null}
        </span>
        <span
          aria-hidden
          className="shrink-0 text-[var(--color-muted)] transition-transform group-open:rotate-90"
        >
          ›
        </span>
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}
