"use client";
import { useLayoutEffect } from "react";
import { reducedMotion, themeColor } from "./gsap";

const ARRIVAL_KEY = "teamtrack:arrive";

/** Called as the sign-in form is sent, so the app knows to open with the rift. */
export function markArrival(on: boolean) {
  try { if (on) sessionStorage.setItem(ARRIVAL_KEY, "1"); else sessionStorage.removeItem(ARRIVAL_KEY); } catch { /* No reveal this time. */ }
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
/** The seam's ragged path: how far column-wise row `j` strays from the centre line. */
const jag = (j: number, t: number) => Math.sin(j * 0.11 + 1) * 2.2 + Math.sin(j * 0.031) * 4 + Math.sin(j * 0.53 + t * 0.004) * 0.7 + (((j * 7919) % 13) / 13 - 0.5) * 1.6;

/**
 * Right after sign-in the app opens through a rift: a navy sheet of pixels covers the screen, a
 * jagged seam of light tears down its middle, and the sheet bursts open from the centre, pixel
 * by pixel, onto the page behind. Plays once per sign-in and never with motion reduced.
 */
export function Rift() {
  useLayoutEffect(() => {
    let arrived = false;
    try { arrived = sessionStorage.getItem(ARRIVAL_KEY) === "1"; } catch { /* Stay put. */ }
    if (!arrived) return;
    markArrival(false);
    if (reducedMotion()) return;
    const canvas = document.createElement("canvas");
    canvas.className = "tt-rift";
    canvas.setAttribute("aria-hidden", "true");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    document.body.append(canvas);

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = window.innerWidth, height = window.innerHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const cell = Math.round((width < 640 ? 7 : 10) * dpr);
    const cols = Math.ceil(canvas.width / cell), rows = Math.ceil(canvas.height / cell);
    const css = (rgbValue: [number, number, number], alpha = 1) => `rgb(${rgbValue.map((c) => Math.round(c * 255)).join(" ")} / ${alpha})`;
    const sheet = css(themeColor("--navy", [0.12, 0.23, 0.37]));
    const light = themeColor("--pop", [0.78, 0.94, 0.24]);
    const ox = cols / 2, oy = rows / 2, rx = cols / 2 + 2, ry = rows / 2 + 2;

    const DURATION = 1500;
    const began = performance.now();
    const draw = (now: number) => {
      const p = clamp01((now - began) / DURATION);
      const seam = clamp01(p / 0.3) * (1 - clamp01((p - 0.6) / 0.2));
      const opening = ease(clamp01((p - 0.28) / 0.72));
      const reach = opening * 1.5;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // The sheet: every pixel the opening has not reached yet, with a lit rim along its edge.
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const ex = Math.abs(i - ox) / rx, ey = Math.abs(j - oy) / ry;
          const d = (ex ** 4 + ey ** 4) ** 0.25 + (((i * 73 + j * 151) % 17) / 17) * 0.22;
          if (d < reach) continue;
          ctx.fillStyle = opening > 0 && d < reach + 0.05 ? css(light, 0.9) : sheet;
          ctx.fillRect(i * cell, j * cell, cell, cell);
        }
      }
      if (seam > 0) {
        ctx.fillStyle = css(light, seam);
        const span = rows * (0.2 + 0.8 * clamp01(p / 0.3));
        for (let j = 0; j < rows; j++) {
          if (Math.abs(j - oy) > span / 2) continue;
          if ((j * 13 + Math.floor(now / 60)) % 7 < 5) ctx.fillRect(Math.round(ox + jag(j, now)) * cell, j * cell, cell - dpr, cell - dpr);
        }
      }
      if (p < 1) requestAnimationFrame(draw);
      else canvas.remove();
    };
    // It runs to its end and removes itself, whatever happens to the component that started it.
    draw(began);
  }, []);
  return null;
}
