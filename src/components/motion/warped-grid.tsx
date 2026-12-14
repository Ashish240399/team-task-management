"use client";
import { useEffect, useRef } from "react";
import { cssColor, onAlwaysAnimateChange, reducedMotion } from "./gsap";

type Ripple = { x: number; y: number; at: number };

/**
 * A fine grid behind the sign-in screen that bulges like a lens around the pointer and ripples
 * outward from every press. With nobody touching it the lens wanders on its own; with motion
 * reduced it is a still, flat grid. Lines take the theme's text colour, the lens its sky blue.
 */
export function WarpedGrid() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let animate = !reducedMotion();
    let width = 0, height = 0, dpr = 1, cell = 32;
    let line = "", glow: [number, number, number] = [0.35, 0.66, 0.9];
    // Target and eased lens position, and how strongly it bends the grid (0 to 1).
    let tx = -999, ty = -999, mx = -999, my = -999, strength = 0, wanted = 0, touched = -Infinity;
    let ripples: Ripple[] = [];
    let frame = 0;

    const palette = () => {
      const styles = getComputedStyle(document.documentElement);
      const [r, g, b] = cssColor(styles.getPropertyValue("--foreground").trim(), [0.5, 0.5, 0.5]).map((c) => Math.round(c * 255));
      line = `rgb(${r} ${g} ${b} / ${document.documentElement.classList.contains("dark") ? 0.11 : 0.1})`;
      glow = cssColor(styles.getPropertyValue("--sky").trim(), glow);
    };
    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      cell = Math.max(26, Math.min(44, width / 30));
    };

    const warp = (x: number, y: number, now: number): [number, number] => {
      const dx = x - mx, dy = y - my, reach = Math.min(width, height) * 0.32;
      const bulge = strength * Math.exp(-(dx * dx + dy * dy) / (reach * reach)) * 0.95;
      let ox = dx * bulge, oy = dy * bulge;
      for (const ripple of ripples) {
        const age = (now - ripple.at) / 1000, rx = x - ripple.x, ry = y - ripple.y, d = Math.hypot(rx, ry) + 0.01;
        const amp = 34 * Math.exp(-age * 1.6) * Math.exp(-((d - age * 520) ** 2) / 3600);
        ox += (rx / d) * amp;
        oy += (ry / d) * amp;
      }
      return [x + ox, y + oy];
    };

    const draw = (now: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const step = cell / 4;
      ctx.beginPath();
      for (let x = -cell; x <= width + cell; x += cell) {
        for (let y = -cell; y <= height + cell; y += step) { const [a, b] = warp(x, y, now); if (y === -cell) ctx.moveTo(a, b); else ctx.lineTo(a, b); }
      }
      for (let y = -cell; y <= height + cell; y += cell) {
        for (let x = -cell; x <= width + cell; x += step) { const [a, b] = warp(x, y, now); if (x === -cell) ctx.moveTo(a, b); else ctx.lineTo(a, b); }
      }
      ctx.strokeStyle = line;
      ctx.lineWidth = 1;
      ctx.stroke();
      if (strength < 0.01) return;
      const [r, g, b] = glow.map((c) => Math.round(c * 255));
      // Light pools inside the lens, and the crossings nearest the pointer light up.
      const pool = ctx.createRadialGradient(mx, my, 0, mx, my, Math.min(width, height) * 0.3);
      pool.addColorStop(0, `rgb(${r} ${g} ${b} / ${0.16 * strength})`);
      pool.addColorStop(1, `rgb(${r} ${g} ${b} / 0)`);
      ctx.fillStyle = pool;
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = `rgb(${r} ${g} ${b} / 0.9)`;
      for (let x = 0; x <= width; x += cell) {
        for (let y = 0; y <= height; y += cell) {
          const d = Math.hypot(x - mx, y - my);
          if (d >= 220) continue;
          const [a, c] = warp(x, y, now), size = 2.6 * (1 - d / 220) * strength;
          ctx.fillRect(a - size / 2, c - size / 2, size, size);
        }
      }
    };

    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      // Left alone (or on a touch screen between taps) the lens drifts in a slow figure.
      if (now - touched > 2500) {
        const t = now * 0.0004;
        tx = width * (0.5 + Math.sin(t * 1.3) * 0.32);
        ty = height * (0.5 + Math.sin(t * 2.1) * 0.28);
        wanted = 0.85;
      }
      if (mx < -900) { mx = tx; my = ty; }
      mx += (tx - mx) * 0.09;
      my += (ty - my) * 0.09;
      strength += (wanted - strength) * 0.05;
      ripples = ripples.filter((ripple) => now - ripple.at < 2600);
      draw(now);
    };

    const move = (event: PointerEvent) => { tx = event.clientX; ty = event.clientY; wanted = 1; touched = performance.now(); };
    const press = (event: PointerEvent) => { ripples.push({ x: event.clientX, y: event.clientY, at: performance.now() }); };
    const start = () => {
      cancelAnimationFrame(frame);
      animate = !reducedMotion();
      if (animate && !document.hidden) frame = requestAnimationFrame(loop);
      else if (!animate) { strength = 0; ripples = []; draw(0); }
    };
    const restyle = () => { palette(); if (!animate) draw(0); };
    const refit = () => { resize(); if (!animate) draw(0); };

    palette();
    resize();
    start();
    const theme = new MutationObserver(restyle);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    const stopAlways = onAlwaysAnimateChange(start);
    window.addEventListener("resize", refit);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", press, { passive: true });
    document.addEventListener("visibilitychange", start);
    return () => {
      cancelAnimationFrame(frame);
      theme.disconnect();
      stopAlways();
      window.removeEventListener("resize", refit);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", press);
      document.removeEventListener("visibilitychange", start);
    };
  }, []);
  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 size-full" />;
}
