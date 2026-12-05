export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export type MorphBox = {
  x: number;
  y: number;
  w: number;
  h: number;
  sw: number;
  sh: number;
};

/** Origin cell in stage-local px — compositor scale source. */
export function boxInStage(
  el: Element,
  stage: Element,
): MorphBox | null {
  const a = el.getBoundingClientRect();
  const b = stage.getBoundingClientRect();
  if (a.width < 2 || a.height < 2 || b.width < 2 || b.height < 2) return null;
  return {
    x: a.left - b.left,
    y: a.top - b.top,
    w: a.width,
    h: a.height,
    sw: b.width,
    sh: b.height,
  };
}

export function morphVars(box: MorphBox): Record<string, string> {
  return {
    "--cf-x": `${box.x.toFixed(1)}px`,
    "--cf-y": `${box.y.toFixed(1)}px`,
    "--cf-sx": (box.w / box.sw).toFixed(4),
    "--cf-sy": (box.h / box.sh).toFixed(4),
  };
}
