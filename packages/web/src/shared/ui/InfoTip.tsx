import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/shared/format";
import { GLOSSARY, type GlossaryKey } from "@/shared/glossary";

const EDGE = 8;
const GAP = 6;
const MAX_W = 288;

type Placement = { top: number; left: number; maxWidth: number };

/**
 * Small "i" explainer. Hover or focus reveals it on desktop; on touch it
 * toggles on tap. Escape, scrolling, or tapping elsewhere closes it. The
 * bubble is portalled to <body> and pinned to the viewport, so a card's
 * rounded overflow can never clip it and it always stays on a phone screen.
 */
export function InfoTip({
  term,
  text,
  label,
  className,
}: {
  /** Glossary key — preferred so the same term reads the same everywhere */
  term?: GlossaryKey;
  /** Free text when there is no glossary entry */
  text?: ReactNode;
  /** Accessible name; defaults to "About <term>" */
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<Placement | null>(null);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const bubbleRef = useRef<HTMLSpanElement>(null);
  const id = useId();
  const body = text ?? (term ? GLOSSARY[term] : null);

  const focusedAt = useRef(0);
  const show = useCallback(() => setOpen(true), []);
  const hide = useCallback(() => {
    setOpen(false);
    setPlace(null);
  }, []);

  // Measure the rendered bubble, then clamp it inside the viewport: centred on
  // the trigger, shifted in from the edges, and flipped above when the space
  // below runs out.
  useLayoutEffect(() => {
    if (!open) return;
    const trigger = wrapRef.current;
    const bubble = bubbleRef.current;
    if (!trigger || !bubble) return;
    const r = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const maxWidth = Math.min(MAX_W, vw - EDGE * 2);
    const bw = Math.min(bubble.offsetWidth, maxWidth);
    const bh = bubble.offsetHeight;
    const centred = r.left + r.width / 2 - bw / 2;
    const left = Math.max(EDGE, Math.min(centred, vw - EDGE - bw));
    const below = r.bottom + GAP;
    const fitsBelow = below + bh <= vh - EDGE;
    const top = fitsBelow || r.top - GAP - bh < EDGE ? below : r.top - GAP - bh;
    setPlace({ top, left, maxWidth });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) hide();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", hide, { passive: true, capture: true });
    window.addEventListener("resize", hide);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", hide, { capture: true });
      window.removeEventListener("resize", hide);
    };
  }, [open, hide]);

  if (!body) return null;

  return (
    <span
      ref={wrapRef}
      className={cn("relative inline-flex align-middle", className)}
      onMouseEnter={show}
      onMouseLeave={hide}
    >
      <button
        type="button"
        aria-label={label ?? (term ? `About ${termLabel(term)}` : "More info")}
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          // A tap that just focused the button (Android) must not toggle it shut again.
          if (open && Date.now() - focusedAt.current > 350) hide();
          else show();
        }}
        onFocus={() => {
          focusedAt.current = Date.now();
          show();
        }}
        onBlur={hide}
        className="-m-3 inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--color-muted)] transition-colors hover:text-[var(--color-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]/35 md:-m-1.5 md:h-7 md:w-7"
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 16v-4" />
          <path d="M12 8h.01" />
        </svg>
      </button>
      {open
        ? createPortal(
            <span
              ref={bubbleRef}
              role="tooltip"
              id={id}
              data-infotip
              className="fixed z-[90] w-max rounded-[var(--radius-md)] border border-[var(--color-line-strong)] bg-[var(--color-ink)] px-3 py-2 text-left text-xs font-normal leading-relaxed text-[var(--color-on-strong)] shadow-[var(--shadow-card)]"
              style={{
                top: place?.top ?? 0,
                left: place?.left ?? EDGE,
                maxWidth: place?.maxWidth ?? Math.min(MAX_W, window.innerWidth - EDGE * 2),
                visibility: place ? "visible" : "hidden",
              }}
            >
              {body}
            </span>,
            document.body,
          )
        : null}
    </span>
  );
}

const TERM_LABELS: Partial<Record<GlossaryKey, string>> = {
  xirr: "XIRR",
  twr: "time-weighted return",
  apr: "APR",
  ltv: "loan to value",
  pad: "the 30-day rule",
  isa: "ISAs",
  sipp: "SIPPs",
  gia: "general investment accounts",
  btl: "buy to let",
  bnpl: "buy now pay later",
  cpi: "CPI",
  fourPercentRule: "the 4% rule",
  netWorth: "net worth",
  monthlyNet: "monthly net",
  stressTest: "stress tests",
  demoMode: "Demo mode",
  liveMode: "Live mode",
  keywordTagging: "keyword tagging",
  tape: "price history",
  rsi: "momentum score",
  steelman: "for and against",
  scout: "Ideas",
  scoutRecalc: "recalculate on this device",
  needsYou: "Needs you",
  clearance: "clearance",
  fit: "match score",
  watchConditions: "watch conditions",
  journal: "decisions",
  hlTrade: "HL trades",
};

function termLabel(term: GlossaryKey) {
  return TERM_LABELS[term] ?? term.replace(/([A-Z])/g, " $1").toLowerCase();
}
