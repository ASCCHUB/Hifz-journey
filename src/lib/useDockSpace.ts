"use client";
// Scroll room under a fixed bottom dock (Recall controls, lesson panel, reading controls).
// A fixed dock floats over the page, so without extra room at the end of the page the last
// lines of a Mushaf page can never be scrolled above it. This measures how much of the screen
// the dock covers from the bottom and publishes it as the CSS variable --dock-space; the
// stylesheet adds that much padding under the page (or inside the page's own scroll area
// during a guided lesson on a phone). Nothing about the Quran text or its line layout changes.
import { useEffect } from "react";

/** Pixels of scroll room a fixed dock needs: the strip of screen it covers from the bottom edge.
 *  A dock the learner has dragged elsewhere only needs its own height. Never more than 85% of the screen. */
export function dockSpace(dock: { top: number; height: number } | null, viewportHeight: number, moved = false): number {
  if (!dock || !(viewportHeight > 0) || !(dock.height > 0)) return 0;
  const covered = moved ? dock.height : viewportHeight - dock.top;
  return Math.round(Math.max(0, Math.min(covered, viewportHeight * 0.85)));
}

const ROOT_CLASS = "has-dock-space";
const VAR = "--dock-space";

/** While `selector` names a fixed dock on screen, keep --dock-space in step with its size and position. */
export function useDockSpace(selector: string | null, watchKey = "") {
  useEffect(() => {
    const root = document.documentElement;
    const clear = () => { root.classList.remove(ROOT_CLASS); root.style.removeProperty(VAR); };
    if (!selector) { clear(); return; }
    let frame = 0; let watched: Element | null = null;
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => schedule());
    const measure = () => {
      const dock = document.querySelector<HTMLElement>(selector);
      if (dock !== watched) { if (watched) ro?.unobserve(watched); if (dock) ro?.observe(dock); watched = dock; }
      const fixed = !!dock && getComputedStyle(dock).position === "fixed";
      const r = fixed ? dock!.getBoundingClientRect() : null;
      const space = dockSpace(r, window.innerHeight, dock?.dataset.moved === "true" || !!dock?.style.top);
      if (space > 0) { root.style.setProperty(VAR, `${space}px`); root.classList.add(ROOT_CLASS); } else clear();
    };
    function schedule() { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); }
    measure();
    // The dock can be re-created (lesson steps, Recall saved/again), so look for it again when the page changes.
    const mo = typeof MutationObserver === "undefined" ? null : new MutationObserver(schedule);
    const scope = document.querySelector(".mushaf-root") || document.body;
    mo?.observe(scope, { childList: true, subtree: true });
    window.addEventListener("resize", schedule, { passive: true });
    window.visualViewport?.addEventListener("resize", schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame); ro?.disconnect(); mo?.disconnect();
      window.removeEventListener("resize", schedule); window.visualViewport?.removeEventListener("resize", schedule);
      clear();
    };
  }, [selector, watchKey]);
}
