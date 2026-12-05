import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Money } from "@/shared/ui";
import { buildFlows } from "@/features/sankey/lib/sankeyGraph";
import type { SankeyBag } from "@/features/sankey/lib/sankeyModel";
import {
  layoutSankey,
  lerpLayout,
  type LaidLink,
  type LaidSankey,
} from "@/features/sankey/lib/sankeyLayout";

function reducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function useChartWidth(ref: RefObject<HTMLDivElement | null>): number {
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const apply = () => setW(Math.max(640, el.clientWidth || 640));
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

function neighborIds(link: LaidLink): Set<string> {
  return new Set([link.id, link.sourceId, link.targetId]);
}

export function SankeyDiagram({ bag }: { bag: SankeyBag }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const width = useChartWidth(wrapRef);
  const target = useMemo(
    () => (width > 0 ? layoutSankey(buildFlows(bag), width) : null),
    [bag, width],
  );
  const [display, setDisplay] = useState<LaidSankey | null>(null);
  const [hover, setHover] = useState<{
    link: LaidLink;
    x: number;
    y: number;
  } | null>(null);
  const displayRef = useRef<LaidSankey | null>(null);
  const first = useRef(true);
  const morphRaf = useRef(0);

  useEffect(() => {
    if (!target) return;
    if (first.current || reducedMotion() || !displayRef.current) {
      first.current = false;
      displayRef.current = target;
      setDisplay(target);
      return;
    }
    const from = displayRef.current;
    const start = performance.now();
    cancelAnimationFrame(morphRaf.current);
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 420);
      const next = lerpLayout(from, target, t);
      displayRef.current = next;
      setDisplay(next);
      if (t < 1) morphRaf.current = requestAnimationFrame(tick);
    };
    morphRaf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(morphRaf.current);
  }, [target]);

  const hot = hover ? neighborIds(hover.link) : null;
  const chart = display ?? target;

  return (
    <div ref={wrapRef} className="relative w-full" data-sankey-chart>
      <div
        className="overflow-visible rounded-[var(--radius-lg)] px-1 py-2"
        style={{
          background:
            "radial-gradient(120% 80% at 50% -10%, #f8fafc 0%, #eef2f6 42%, #e4e9f0 100%)",
          boxShadow:
            "inset 0 1px 0 rgba(255,255,255,0.7), 0 12px 40px rgba(15,23,42,0.08)",
        }}
      >
        <div className="sk-draw-in">
          <div
            className="origin-center"
            style={{
              transform: "perspective(1800px) rotateX(4deg)",
              transformOrigin: "center 60%",
            }}
          >
          {chart ? (
          <svg
            data-sankey-ready={chart.ok ? "1" : "0"}
            data-sankey-links={chart.links.length}
            viewBox={`0 0 ${chart.width} ${chart.height}`}
            width="100%"
            height={chart.height}
            role="img"
            aria-label="Household income flowing to spend"
          >
            <defs>
              <filter id="sk-soft" x="-20%" y="-20%" width="140%" height="160%">
                <feGaussianBlur in="SourceAlpha" stdDeviation="2.2" result="b" />
                <feOffset dx="1.2" dy="2.4" result="o" />
                <feFlood floodColor="#0f172a" floodOpacity="0.16" />
                <feComposite in2="o" operator="in" />
                <feMerge>
                  <feMergeNode />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              <filter id="sk-node" x="-30%" y="-20%" width="160%" height="160%">
                <feDropShadow
                  dx="0.6"
                  dy="1.4"
                  stdDeviation="1.4"
                  floodColor="#0f172a"
                  floodOpacity="0.22"
                />
              </filter>
              {chart.links.map((l) => (
                <linearGradient
                  key={`g-${l.id}`}
                  id={`sk-g-${l.id}`}
                  x1={l.sx}
                  y1={(l.sy0 + l.sy1) / 2}
                  x2={l.tx}
                  y2={(l.ty0 + l.ty1) / 2}
                  gradientUnits="userSpaceOnUse"
                >
                  <stop offset="0%" stopColor={l.fill} stopOpacity="0.92" />
                  <stop offset="100%" stopColor={l.fill} stopOpacity="0.55" />
                </linearGradient>
              ))}
            </defs>

            <g>
              {chart.links.map((l) => {
                const on = !hot || hot.has(l.id);
                return (
                  <g
                    key={l.id}
                    data-sankey-link={l.id}
                    data-value={l.value.toFixed(4)}
                    opacity={on ? 1 : 0.12}
                    style={{ transition: "opacity 140ms linear" }}
                  >
                    <path d={l.d} fill="#0f172a" opacity="0.1" transform="translate(2.6 3.8)" />
                    <path d={l.dSide} fill={l.fill} opacity="0.28" />
                    <path
                      d={l.d}
                      fill={`url(#sk-g-${l.id})`}
                      filter="url(#sk-soft)"
                    />
                    <path
                      d={l.d}
                      fill="none"
                      stroke="rgba(255,255,255,0.28)"
                      strokeWidth="0.8"
                    />
                    <path
                      d={l.d}
                      fill="transparent"
                      stroke="transparent"
                      strokeWidth="14"
                      className="cursor-pointer"
                      onPointerEnter={(e) => {
                        const box = wrapRef.current?.getBoundingClientRect();
                        setHover({
                          link: l,
                          x: e.clientX - (box?.left ?? 0),
                          y: e.clientY - (box?.top ?? 0),
                        });
                      }}
                      onPointerMove={(e) => {
                        const box = wrapRef.current?.getBoundingClientRect();
                        setHover({
                          link: l,
                          x: e.clientX - (box?.left ?? 0),
                          y: e.clientY - (box?.top ?? 0),
                        });
                      }}
                      onPointerLeave={() => setHover(null)}
                    />
                  </g>
                );
              })}

              {(chart.headers ?? []).map((h) => (
                <text
                  key={`h-${h.label}-${h.x}`}
                  x={h.x}
                  y={16}
                  textAnchor="middle"
                  fill="#64748b"
                  fontSize="10"
                  fontWeight="600"
                >
                  {h.label}
                </text>
              ))}

              {chart.nodes.map((n) => {
                const on = !hot || hot.has(n.id);
                const lastCol = chart.lastCol;
                const fat =
                  n.h >= 34 &&
                  (n.kind === "person" ||
                    n.kind === "taxable" ||
                    n.kind === "net" ||
                    n.kind === "joint" ||
                    n.kind === "pot" ||
                    n.kind === "cash");
                const labelLeft = !fat && n.column === 0;
                const labelRight = !fat && n.column === lastCol;
                const labelMid = !fat && !labelLeft && !labelRight && n.h >= 10;
                const show =
                  fat ||
                  n.h >= 6 ||
                  n.kind === "leftover" ||
                  n.kind === "shortfall" ||
                  n.kind === "unlisted" ||
                  n.kind === "deduction" ||
                  n.kind === "joint";
                const font = n.h < 11 && !fat ? 9 : 10.5;
                return (
                  <g
                    key={n.id}
                    data-sankey-node={n.id}
                    opacity={on ? 1 : 0.2}
                    style={{ transition: "opacity 140ms linear" }}
                  >
                    <rect
                      x={n.x}
                      y={n.y}
                      width={n.w}
                      height={Math.max(n.h, 0.8)}
                      rx={5}
                      fill={n.fill}
                      filter="url(#sk-node)"
                    />
                    <rect
                      x={n.x}
                      y={n.y}
                      width={n.w}
                      height={Math.min(3.2, n.h)}
                      rx={5}
                      fill="rgba(255,255,255,0.32)"
                    />
                    <rect
                      x={n.x + n.w - 3}
                      y={n.y}
                      width={3}
                      height={Math.max(n.h, 0.8)}
                      fill={n.fillDeep}
                      opacity="0.55"
                    />
                    {fat ? (
                      <text
                        x={n.x + n.w / 2}
                        y={n.y + n.h / 2 + 3.5}
                        textAnchor="middle"
                        fill="#f8fafc"
                        fontSize={n.h >= 56 ? 11 : 9}
                        fontWeight="650"
                      >
                        {n.label}
                      </text>
                    ) : show && labelLeft ? (
                      <text
                        x={n.x - 8}
                        y={n.y + n.h / 2 + 3.5}
                        textAnchor="end"
                        fill="#334155"
                        fontSize={font}
                      >
                        {n.label}
                      </text>
                    ) : show && labelRight ? (
                      <text
                        x={n.x + n.w + 8}
                        y={n.y + n.h / 2 + 3.5}
                        textAnchor="start"
                        fill="#334155"
                        fontSize={font}
                      >
                        {n.label}
                      </text>
                    ) : show && labelMid ? (
                      <text
                        x={n.x + n.w / 2}
                        y={n.y - 3}
                        textAnchor="middle"
                        fill="#475569"
                        fontSize="8"
                      >
                        {n.label}
                      </text>
                    ) : null}
                  </g>
                );
              })}
            </g>
          </svg>
          ) : (
            <div className="h-[680px]" aria-hidden />
          )}
          </div>
        </div>
      </div>

      {hover ? (
        <div
          className="pointer-events-none absolute z-10 whitespace-nowrap rounded-full border border-[var(--color-line-strong)] bg-[var(--color-surface)]/95 px-2.5 py-1 text-[11px] text-[var(--color-ink)] shadow-[var(--shadow-sm)] backdrop-blur-sm"
          style={{
            left: Math.min(Math.max(8, hover.x + 12), width - 220),
            top: Math.max(8, hover.y - 28),
          }}
          data-sankey-readout
        >
          <span className="text-[var(--color-ink-secondary)]">
            {hover.link.fromLabel} → {hover.link.toLabel}
          </span>
          <span className="ml-2 font-medium">
            <Money
              value={hover.link.value}
              size="sm"
              signed={
                hover.link.sourceId.includes("shortfall") ||
                hover.link.targetId.includes("leftover")
              }
            />
          </span>
        </div>
      ) : null}
    </div>
  );
}
