"use client";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP);

const ALWAYS_ANIMATE_KEY = "teamtrack:always-animate";
const ALWAYS_ANIMATE_EVENT = "teamtrack:always-animate";

/** The device asks for less motion (Windows "Animation effects" off, iOS "Reduce Motion", …). */
export function deviceReducesMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/** Someone chose "Always animate" in the Appearance menu, overriding the device for this app. */
export function alwaysAnimate() {
  try { return localStorage.getItem(ALWAYS_ANIMATE_KEY) === "on"; } catch { return false; }
}

export function setAlwaysAnimate(on: boolean) {
  try { localStorage.setItem(ALWAYS_ANIMATE_KEY, on ? "on" : "off"); } catch { /* The choice lasts this page. */ }
  window.dispatchEvent(new CustomEvent(ALWAYS_ANIMATE_EVENT));
}

export function onAlwaysAnimateChange(listener: () => void) {
  window.addEventListener(ALWAYS_ANIMATE_EVENT, listener);
  return () => window.removeEventListener(ALWAYS_ANIMATE_EVENT, listener);
}

/** Motion is decoration: anyone who asks their device for less of it gets none, unless they opt back in. */
export function reducedMotion() {
  return deviceReducesMotion() && !alwaysAnimate();
}

/**
 * GSAP writes `translate: none` while it animates, which drops Tailwind's translate classes (the
 * dialog is centred with -translate-x-1/2, the password toggle with -translate-y-1/2). This hands
 * that translate to GSAP first so nothing jumps; clearProps gives it back to the stylesheet.
 * Returns the adopted offsets, or null when the element has no translate of its own.
 */
export function adoptTranslate(el: HTMLElement): gsap.TweenVars | null {
  if (gsap.getProperty(el, "xPercent") || gsap.getProperty(el, "x") || gsap.getProperty(el, "yPercent") || gsap.getProperty(el, "y")) {
    return null; // Already adopted by a running tween.
  }
  const own = getComputedStyle(el).translate;
  if (!own || own === "none") return null;
  const base: gsap.TweenVars = {};
  own.split(" ").slice(0, 2).forEach((value, i) => {
    const [px, percent] = i === 0 ? ["x", "xPercent"] : ["y", "yPercent"];
    base[value.endsWith("%") ? percent : px] = parseFloat(value);
  });
  gsap.set(el, base);
  return base;
}

/** Any CSS colour (oklch included) as sRGB channels from 0 to 1, read back through a 1px canvas. */
let probe: CanvasRenderingContext2D | null = null;
export function cssColor(value: string, fallback: [number, number, number] = [0.45, 0.4, 0.95]): [number, number, number] {
  if (!value) return fallback;
  if (!probe) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    probe = canvas.getContext("2d", { willReadFrequently: true });
  }
  if (!probe) return fallback;
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = "#000";
  probe.fillStyle = value;
  probe.fillRect(0, 0, 1, 1);
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
  return [r / 255, g / 255, b / 255];
}

export function themeColor(name: string, fallback?: [number, number, number]) {
  return cssColor(getComputedStyle(document.documentElement).getPropertyValue(name).trim(), fallback);
}

export { gsap, useGSAP };
