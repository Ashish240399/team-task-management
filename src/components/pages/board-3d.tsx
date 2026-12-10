"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Box, Hand, LocateFixed, RotateCcw, RotateCw, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { gsap, reducedMotion } from "@/components/motion/gsap";

const STORAGE_KEY = "teamtrack:board3d";
const VIEW_KEY = "teamtrack:board3d-view";
type View = { tilt: number; spin: number; zoom: number };
/** Looking down at the table from a front corner, like a holographic desk. */
const START: View = { tilt: 40, spin: -18, zoom: 0.84 };
const FLAT: View = { tilt: 0, spin: 0, zoom: 1 };
const LIMIT = { tilt: [0, 64], spin: [-180, 180], zoom: [0.55, 1.15] } as const;
const DRAG_SLOP = 6; // px before a press becomes a drag
/** The board turns and tilts around a point 45% of the way down it. */
const PIVOT = 0.45;
const desktop = () => window.matchMedia("(min-width: 768px)").matches;
const clamp = (value: number, [min, max]: readonly [number, number]) => Math.min(max, Math.max(min, value));

/**
 * The table turns around its own surface (rotateZ), then tilts away from the viewer (rotateX).
 * Tilting and zooming pull the board's top edge down towards its pivot, which would leave an empty
 * gap under the page title; lifting it by the same amount keeps the table up where the page starts.
 */
function render(el: HTMLElement | null, { tilt, spin, zoom }: View) {
  if (!el) return;
  if (tilt === 0 && spin === 0 && zoom === 1) { el.style.transform = ""; return; }
  const lift = el.offsetHeight * PIVOT * (1 - zoom * Math.cos((tilt * Math.PI) / 180));
  el.style.transform = `translateY(${-lift}px) perspective(1800px) rotateX(${tilt}deg) rotateZ(${spin}deg) scale(${zoom})`;
}

/** Only the three numbers: GSAP keeps its own bookkeeping on the object it animates. */
function save({ tilt, spin, zoom }: View) {
  try { localStorage.setItem(VIEW_KEY, JSON.stringify({ tilt, spin, zoom })); } catch { /* The angle lasts this page. */ }
}

function savedView(): View {
  try {
    const view = JSON.parse(localStorage.getItem(VIEW_KEY) ?? "null") as View | null;
    if (view && [view.tilt, view.spin, view.zoom].every(Number.isFinite)) return view;
  } catch { /* Fall back to the starting view. */ }
  return START;
}

/**
 * The dashboard as a holographic table. Drag it to turn it around and tilt it, or use the
 * controls; the panels stay real HTML, so text is crisp, everything stays clickable and screen
 * readers are unaffected. Desktop only (tilted panels are too small on a phone); each person's
 * choice and angle are remembered.
 */
export function Board3D({ children }: { children: ReactNode }) {
  const board = useRef<HTMLDivElement>(null);
  const view = useRef<View>({ ...FLAT });
  const [on, setOn] = useState(false);

  const go = useCallback((target: Partial<View>, duration = 0.9, ease = "power3.out") => gsap.to(view.current, {
    ...target, duration: reducedMotion() ? 0 : duration, ease, overwrite: true, onUpdate: () => render(board.current, view.current),
  }), []);
  const nudge = (change: Partial<View>) => {
    const v = view.current;
    const target = {
      tilt: clamp(v.tilt + (change.tilt ?? 0), LIMIT.tilt),
      spin: clamp(v.spin + (change.spin ?? 0), LIMIT.spin),
      zoom: clamp(v.zoom + (change.zoom ?? 0), LIMIT.zoom),
    };
    go(target, 0.6).then(() => save(view.current));
  };

  useEffect(() => {
    let saved = false;
    try { saved = localStorage.getItem(STORAGE_KEY) === "on"; } catch { /* Stay flat. */ }
    if (saved && desktop()) {
      Object.assign(view.current, savedView());
      render(board.current, view.current);
      setOn(true);
    }
    const media = window.matchMedia("(min-width: 768px)");
    const flatten = () => {
      if (media.matches) return;
      gsap.killTweensOf(view.current);
      Object.assign(view.current, FLAT);
      render(board.current, view.current);
      setOn(false);
    };
    media.addEventListener("change", flatten);
    return () => media.removeEventListener("change", flatten);
  }, []);

  // Drag anywhere on the table to turn and tilt it. A press that does not move stays a click.
  useEffect(() => {
    const el = board.current;
    if (!el || !on) return;
    let start: { x: number; y: number; view: View; id: number } | null = null;
    let dragging = false;
    let aim: View = { ...view.current };
    const down = (event: PointerEvent) => {
      if (event.button !== 0 || !event.isPrimary) return;
      start = { x: event.clientX, y: event.clientY, view: { ...view.current }, id: event.pointerId };
      dragging = false;
    };
    const move = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (!dragging) {
        if (Math.hypot(dx, dy) < DRAG_SLOP) return;
        dragging = true;
        el.setPointerCapture(event.pointerId);
        el.dataset.dragging = "true";
      }
      aim = { ...start.view, spin: clamp(start.view.spin + dx * 0.3, LIMIT.spin), tilt: clamp(start.view.tilt - dy * 0.25, LIMIT.tilt) };
      go(aim, 0.35, "power2.out");
    };
    const up = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return;
      if (dragging) {
        delete el.dataset.dragging;
        save(aim); // Where the drag ended, not where the easing has got to.
        // The release would otherwise click whatever is under the pointer.
        const swallow = (click: MouseEvent) => { click.preventDefault(); click.stopPropagation(); };
        window.addEventListener("click", swallow, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
      }
      start = null;
      dragging = false;
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
  }, [on, go]);

  const toggle = () => {
    const next = !on;
    setOn(next);
    try { localStorage.setItem(STORAGE_KEY, next ? "on" : "off"); } catch { /* The choice lasts this page. */ }
    go(next ? savedView() : FLAT, 1.1, "power3.inOut");
  };

  return (
    <>
      <div className="mb-3 hidden items-center justify-end gap-2 md:flex">
        {on && (
          <div role="group" aria-label="3D view controls" className="glass flex items-center gap-0.5 rounded-xl border border-(--glass-edge) p-1">
            <span className="flex items-center gap-1.5 px-2 text-xs text-muted-foreground"><Hand className="size-3.5" aria-hidden="true" />Drag the board to turn it</span>
            <Button variant="ghost" size="icon-sm" aria-label="Turn left" onClick={() => nudge({ spin: -30 })}><RotateCcw /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Turn right" onClick={() => nudge({ spin: 30 })}><RotateCw /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Zoom out" onClick={() => nudge({ zoom: -0.1 })}><ZoomOut /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Zoom in" onClick={() => nudge({ zoom: 0.1 })}><ZoomIn /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Reset view" onClick={() => { go(START, 0.8); try { localStorage.removeItem(VIEW_KEY); } catch { /* Nothing saved. */ } }}><LocateFixed /></Button>
          </div>
        )}
        <Button variant="outline" size="sm" aria-pressed={on} onClick={toggle}><Box />{on ? "Flat view" : "3D view"}</Button>
      </div>
      {/* Turned, the board's corners can reach past the page's sides; clip that so no sideways
          scrollbar appears. Vertically it stays free, so the raised far edge is never cut. */}
      <div className="[overflow-clip-margin:1rem] [overflow-x:clip]">
        <div ref={board} data-board3d={on ? "on" : "off"} className="rounded-3xl transition-[background-color,box-shadow,padding] duration-700 [transform-origin:50%_45%] data-[board3d=on]:md:board-3d data-[dragging=true]:cursor-grabbing data-[dragging=true]:select-none data-[board3d=on]:md:cursor-grab">
          {children}
        </div>
      </div>
    </>
  );
}
