import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import {
  flushActivityNow,
  recordActivity,
  viewportBucket,
} from "@/features/settings/lib/activityLog";

const IDLE_MS = 75_000;
const SEARCH_WAIT_MS = 900;

const ACTION_SEL = [
  "a[href]",
  "button",
  "summary",
  "select",
  "label",
  "[role='button']",
  "[role='tab']",
  "[role='menuitem']",
  "[role='option']",
  "[data-track]",
  "th[aria-sort]",
  "input[type='checkbox']",
  "input[type='radio']",
  "input[type='submit']",
].join(",");

function isTypingField(el: Element): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el instanceof HTMLTextAreaElement) return true;
  if (!(el instanceof HTMLInputElement)) return false;
  const t = (el.type || "text").toLowerCase();
  return ![
    "checkbox",
    "radio",
    "submit",
    "button",
    "reset",
    "file",
    "hidden",
    "range",
    "color",
  ].includes(t);
}

function controlName(el: Element): string {
  if (el instanceof HTMLElement) {
    const track = el.getAttribute("data-track");
    if (track) return track;
    const labelled = el.getAttribute("aria-label");
    if (labelled) return labelled;
    const title = el.getAttribute("title");
    if (title) return title;
  }
  if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) {
    if (el.name) return el.name;
  }
  const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
  if (text) return text;
  if (el instanceof HTMLElement && el.id) return el.id;
  return el.tagName.toLowerCase();
}

function controlKind(el: Element): string {
  if (el instanceof HTMLAnchorElement) return "link";
  if (el instanceof HTMLSelectElement) return "select";
  if (el instanceof HTMLInputElement) return el.type || "input";
  const role = el.getAttribute("role");
  if (role) return role;
  if (el.hasAttribute("data-track")) return "track";
  return el.tagName.toLowerCase();
}

function internalHref(el: Element): string | undefined {
  if (!(el instanceof HTMLAnchorElement)) return undefined;
  try {
    const u = new URL(el.href, window.location.origin);
    if (u.origin !== window.location.origin) return undefined;
    return `${u.pathname}${u.search}`;
  } catch {
    return undefined;
  }
}

function searchShape(value: string): string {
  const v = value.trim();
  const parts: string[] = [`len ${Math.min(v.length, 80)}`];
  if (/\d/.test(v)) parts.push("has number");
  if (/\b\d{4}\b/.test(v) || /\d{1,2}\/\d{1,2}/.test(v)) parts.push("has date");
  if (/[A-Za-z]{3,}/.test(v)) parts.push("has words");
  if (/£/.test(v)) parts.push("has £");
  return parts.join(" · ");
}

function looksLikeSearch(el: HTMLInputElement | HTMLTextAreaElement): boolean {
  const blob = `${el.name} ${el.id} ${el.placeholder} ${el.getAttribute("aria-label") ?? ""}`.toLowerCase();
  return (
    (el instanceof HTMLInputElement && el.type === "search") ||
    blob.includes("search") ||
    blob.includes("find")
  );
}

/** Capture page time + clicks. Mount once inside the router. */
export function ActivityTracker() {
  const location = useLocation();
  const { isDemo } = useAppMode();
  const pageStarted = useRef(0);
  const pagePath = useRef("");
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idle = useRef(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const demoRef = useRef(isDemo);
  demoRef.current = isDemo;

  useEffect(() => {
    function closePage(type: "leave" | "hide" | "idle") {
      const path = pagePath.current;
      if (!path || !pageStarted.current) return;
      const ms = Date.now() - pageStarted.current;
      if (ms >= 400) {
        recordActivity({
          type,
          path,
          ms,
          demo: demoRef.current,
          vp: viewportBucket(),
        });
      }
      pageStarted.current = 0;
    }

    function openPage(path: string) {
      pagePath.current = path;
      pageStarted.current = Date.now();
      idle.current = false;
      recordActivity({
        type: "page",
        path,
        demo: demoRef.current,
        vp: viewportBucket(),
      });
    }

    function bumpIdle() {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      if (idle.current) {
        idle.current = false;
        if (pagePath.current) {
          recordActivity({
            type: "resume",
            path: pagePath.current,
            demo: demoRef.current,
            vp: viewportBucket(),
          });
          pageStarted.current = Date.now();
        }
      }
      idleTimer.current = setTimeout(() => {
        if (!idle.current) {
          idle.current = true;
          closePage("idle");
        }
      }, IDLE_MS);
    }

    function onPointerDown(e: PointerEvent) {
      bumpIdle();
      const t = e.target;
      if (!(t instanceof Element)) return;
      if (t.closest("[data-activity='ignore']")) return;
      const svg = t.closest("svg[role='img']");
      if (svg) {
        recordActivity({
          type: "scrub",
          path: pagePath.current || window.location.pathname,
          name: svg.getAttribute("aria-label") || "chart",
          kind: "chart",
          demo: demoRef.current,
          vp: viewportBucket(),
        });
      }
    }

    function onClick(e: MouseEvent) {
      bumpIdle();
      const t = e.target;
      if (!(t instanceof Element)) return;
      if (t.closest("[data-activity='ignore']")) return;
      const el = t.closest(ACTION_SEL);
      if (!el || isTypingField(el)) return;
      recordActivity({
        type: "click",
        path: pagePath.current || window.location.pathname,
        name: controlName(el),
        kind: controlKind(el),
        href: internalHref(el),
        demo: demoRef.current,
        vp: viewportBucket(),
      });
    }

    function onChange(e: Event) {
      bumpIdle();
      const t = e.target;
      if (!(t instanceof Element)) return;
      if (t.closest("[data-activity='ignore']")) return;
      if (isTypingField(t)) return;
      recordActivity({
        type: "change",
        path: pagePath.current || window.location.pathname,
        name: controlName(t),
        kind: controlKind(t),
        demo: demoRef.current,
        vp: viewportBucket(),
      });
    }

    function onInput(e: Event) {
      bumpIdle();
      const t = e.target;
      if (
        !(t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement)
      ) {
        return;
      }
      if (!looksLikeSearch(t)) return;
      if (searchTimer.current) clearTimeout(searchTimer.current);
      const path = pagePath.current || window.location.pathname;
      const shape = searchShape(t.value);
      searchTimer.current = setTimeout(() => {
        recordActivity({
          type: "search",
          path,
          name: shape,
          kind: "search",
          demo: demoRef.current,
          vp: viewportBucket(),
        });
      }, SEARCH_WAIT_MS);
    }

    function onVisibility() {
      if (document.hidden) {
        closePage("hide");
        flushActivityNow();
      } else if (pagePath.current) {
        recordActivity({
          type: "show",
          path: pagePath.current,
          demo: demoRef.current,
          vp: viewportBucket(),
        });
        pageStarted.current = Date.now();
        bumpIdle();
      }
    }

    function onLeave() {
      closePage("leave");
      flushActivityNow();
    }

    openPage(`${location.pathname}${location.search}`);
    bumpIdle();

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("change", onChange, true);
    document.addEventListener("input", onInput, true);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onLeave);
    window.addEventListener("beforeunload", onLeave);

    return () => {
      closePage("leave");
      flushActivityNow();
      if (idleTimer.current) clearTimeout(idleTimer.current);
      if (searchTimer.current) clearTimeout(searchTimer.current);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("change", onChange, true);
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onLeave);
      window.removeEventListener("beforeunload", onLeave);
    };
    // Mount once — path changes are handled below so we don't drop listeners.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const next = `${location.pathname}${location.search}`;
    if (!pagePath.current) {
      pagePath.current = next;
      return;
    }
    if (next === pagePath.current) return;
    if (pageStarted.current) {
      const ms = Date.now() - pageStarted.current;
      if (ms >= 400) {
        recordActivity({
          type: "leave",
          path: pagePath.current,
          ms,
          demo: demoRef.current,
          vp: viewportBucket(),
        });
      }
    }
    pagePath.current = next;
    pageStarted.current = Date.now();
    idle.current = false;
    recordActivity({
      type: "page",
      path: next,
      demo: demoRef.current,
      vp: viewportBucket(),
    });
  }, [location.pathname, location.search]);

  return null;
}
