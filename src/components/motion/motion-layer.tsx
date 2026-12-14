"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { onAlwaysAnimateChange, reducedMotion, themeColor } from "./gsap";
import { startReveals } from "./reveal";
import { pressable, startPress, startTaps } from "./press";
import { startSpotlight } from "./spotlight";
import { startRowLens, startTabLens } from "./lens";
import { companionEnabled, onCheer, onCompanionToggle, watchToasts, type Reaction } from "./companion-events";
import type { Burst } from "./burst";
import type { Companion } from "./companion";
import type { Effects } from "./effects";

/**
 * Mounted once in the root layout. Adds the app-wide motion without any page opting in:
 * GSAP entrances for cards, dialogs, sheets and menus, a spring on every press, a light that
 * follows the pointer across cards, glass lenses that glide over rows and tabs, and the Three.js
 * layers (aurora background, click burst and the hero companion), loaded lazily so they never
 * delay a page. The hero follows presses anywhere and greets every new page, and every action's
 * real result (task actions report it, every other screen shows a toast) plays its own effect.
 */
export function MotionLayer() {
  const companionRef = useRef<Companion | null>(null);
  const pathname = usePathname();
  const firstPage = useRef(true);
  // "Always animate" in the Appearance menu restarts everything below with motion on or off.
  const [restart, setRestart] = useState(0);
  useEffect(() => onAlwaysAnimateChange(() => setRestart((n) => n + 1)), []);

  // Each new page gets a visit from the hero, so people notice it wherever they are.
  useEffect(() => {
    if (firstPage.current) { firstPage.current = false; return; }
    companionRef.current?.pageChanged();
  }, [pathname]);

  useEffect(() => {
    const animate = !reducedMotion();
    const cleanups: (() => void)[] = [];
    let disposed = false;
    let burst: Burst | null = null;
    let effects: Effects | null = null;
    let lastPress: { x: number; y: number; at: number } | null = null;

    // Inline styles on server HTML that React has not hydrated yet break hydration, so reveals
    // wait for the first load to settle. Later navigations render on the client and animate.
    let idle = 0;
    const begin = () => {
      // The tab lens adds an element to each tab strip, so it waits for hydration like the reveals.
      idle = window.setTimeout(() => { if (!disposed) cleanups.push(startReveals(), startTabLens()); }, 400);
    };
    if (animate) {
      if (document.readyState === "complete") begin();
      else window.addEventListener("load", begin, { once: true });
      cleanups.push(() => { window.removeEventListener("load", begin); clearTimeout(idle); });
    }
    if (animate) cleanups.push(startPress(), startSpotlight(), startRowLens());
    // Wherever someone presses, on a control or on empty space, the hero heads there; a control
    // also gets a burst. On touch screens only a real tap counts, never the start of a scroll.
    cleanups.push(startTaps((x, y, target) => {
      const control = pressable(target);
      lastPress = { x, y, at: performance.now() };
      if (control) burst?.fire(x, y, themeColor(control.dataset.variant === "destructive" ? "--destructive" : "--primary"));
      companionRef.current?.press(x, y, !!control);
    }));

    // One place hears every result. A task action reports its own and then also shows a toast,
    // so a toast right after a report is the same event.
    let lastReport = -Infinity;
    const react = ({ mood, effect }: Reaction, reported: boolean) => {
      const now = performance.now();
      if (!reported && now - lastReport < 800) return;
      if (reported) lastReport = now;
      companionRef.current?.react(mood);
      // The effect starts where the person last pressed, if that was recent enough to be the cause.
      effects?.play(effect, lastPress && now - lastPress.at < 15_000 ? lastPress : undefined);
    };
    if (animate) cleanups.push(onCheer((reaction) => react(reaction, true)), watchToasts((reaction) => react(reaction, false)));

    void Promise.all([import("./aurora"), import("./stage"), import("./burst"), import("./companion"), import("./effects")])
      .then(([{ createAurora }, { createStage }, { createBurst }, { createCompanion }, { createEffects }]) => {
        if (disposed) return;
        const aurora = createAurora(animate);
        if (aurora) cleanups.push(aurora);
        if (!animate) return;
        const stage = createStage();
        if (stage) burst = createBurst(stage);
        effects = createEffects(burst);
        cleanups.push(() => { effects?.dispose(); effects = null; });
        if (!stage) return;
        const setCompanion = (on: boolean) => {
          if (on && !companionRef.current) companionRef.current = createCompanion(stage, burst);
          if (!on && companionRef.current) { companionRef.current.dispose(); companionRef.current = null; }
        };
        setCompanion(companionEnabled());
        const stopToggle = onCompanionToggle(setCompanion);
        cleanups.push(() => { stopToggle(); setCompanion(false); burst?.dispose(); stage.dispose(); });
      })
      .catch(() => { /* Decoration only: the CSS gradient stays if WebGL code fails to load. */ });

    return () => {
      disposed = true;
      cleanups.forEach((cleanup) => cleanup());
    };
  }, [restart]);
  return null;
}
