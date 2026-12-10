import { adoptTranslate, gsap, themeColor } from "./gsap";
import type { Burst } from "./burst";
import type { ActionEffect } from "./companion-events";

type RGB = [number, number, number];
type Point = { x: number; y: number };
const WHITE: RGB = [1, 1, 1];
const CONFETTI: RGB[] = [[0.99, 0.88, 0.28], [0.4, 0.91, 0.98], [0.98, 0.45, 0.7], [0.55, 0.95, 0.6], [0.65, 0.55, 1]];
const DUST: RGB[] = [[0.7, 0.72, 0.8], [0.5, 0.52, 0.62]];
const UP = Math.PI / 2;

/** Icons drawn stroke by stroke inside the badge. */
const ICONS = {
  check: ["M6.5 12.5l3.8 3.8L17.5 8.5"],
  play: ["M9 6.5l9 5.5-9 5.5z"],
  pause: ["M9 6.5v11", "M15 6.5v11"],
  plus: ["M12 5.5v13", "M5.5 12h13"],
  trash: ["M5.5 8h13", "M9.5 8V5.5h5V8", "M7.5 8l1 10.5h7l1-10.5"],
  cross: ["M7 7l10 10", "M17 7L7 17"],
} as const;

export type Effects = { play: (effect: ActionEffect, origin?: Point) => void; dispose: () => void };

/**
 * A short, distinct screen effect for each kind of action result: a launch for starting work,
 * confetti and a drawn tick for finishing it, ripples for a pause, sparkles for creating, dust for
 * deleting and a red flash with a shake for an error. Each plays on the action's real outcome and
 * never blocks input. Particles go through the Three.js burst; badges and light are DOM + GSAP.
 */
export function createEffects(burst: Burst | null): Effects {
  const layer = document.createElement("div");
  layer.className = "tt-fx";
  layer.setAttribute("aria-hidden", "true");
  document.body.append(layer);
  const live = new Set<gsap.core.Animation>();
  /** Remember a running animation so dispose can stop it, keeping whatever it does when it finishes. */
  const track = <T extends gsap.core.Animation>(animation: T) => {
    live.add(animation);
    const finish = animation.eventCallback("onComplete");
    animation.eventCallback("onComplete", () => { live.delete(animation); finish?.(); });
    return animation;
  };
  const add = (className: string, color: string) => {
    const el = document.createElement("div");
    el.className = className;
    el.style.setProperty("--fx", color);
    layer.append(el);
    return el;
  };
  /** The middle of the page area, a little above centre. */
  const centre = (): Point => {
    const main = document.getElementById("main")?.getBoundingClientRect();
    return { x: main ? Math.min(window.innerWidth - 60, main.left + main.width / 2) : window.innerWidth / 2, y: window.innerHeight * 0.4 };
  };
  const fire = (at: Point, rgb: RGB, options: Parameters<Burst["fire"]>[3]) => burst?.fire(at.x, at.y, rgb, options);
  const soon = (seconds: number, fn: () => void) => track(gsap.delayedCall(seconds, fn));

  let currentBadge: { el: HTMLElement[]; tl: gsap.core.Timeline } | null = null;
  const badge = (icon: keyof typeof ICONS, color: string) => {
    if (currentBadge) { currentBadge.tl.kill(); currentBadge.el.forEach((el) => el.remove()); }
    const at = centre();
    const ring = add("tt-fx-ring", color);
    const el = add("tt-fx-badge glass", color);
    el.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[icon].map((d) => `<path pathLength="1" d="${d}"/>`).join("")}</svg>`;
    gsap.set([el, ring], { left: at.x, top: at.y });
    const tl = track(gsap.timeline({ onComplete: () => { el.remove(); ring.remove(); currentBadge = null; } }))
      .fromTo(el, { scale: 0.2, opacity: 0, rotate: -18 }, { scale: 1, opacity: 1, rotate: 0, duration: 0.5, ease: "back.out(2.6)" })
      .fromTo(el.querySelectorAll("path"), { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.4, ease: "power2.out", stagger: 0.1 }, 0.15)
      .fromTo(ring, { scale: 0.6, opacity: 0.8 }, { scale: 2.6, opacity: 0, duration: 0.9, ease: "power2.out" }, 0.1)
      .to(el, { scale: 1.2, opacity: 0, duration: 0.35, ease: "power2.in" }, 1.25);
    currentBadge = { el: [el, ring], tl };
  };

  /** A streak of light racing across the page just under the top bar. */
  const streak = (color: string) => {
    const el = add("tt-fx-streak", color);
    const top = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
    gsap.set(el, { top });
    track(gsap.timeline({ onComplete: () => el.remove() }))
      .fromTo(el, { scaleX: 0, opacity: 1 }, { scaleX: 1, duration: 0.5, ease: "power3.out" })
      .to(el, { opacity: 0, duration: 0.45 }, 0.4);
  };

  const effects: Record<ActionEffect, (origin: Point) => void> = {
    // Lift-off: sparks shoot upward from the button, a ring pulses out and light races across the top.
    start(origin) {
      const primary = themeColor("--primary");
      badge("play", "var(--primary)");
      streak("var(--primary)");
      fire(origin, primary, { sparks: 0, ringSize: 130, duration: 0.8 });
      fire(origin, primary, { sparks: 44, angle: UP, cone: 0.7, spread: 5, gravity: -60, ring: false, colors: [primary, [0.4, 0.91, 0.98], WHITE], duration: 1 });
      soon(0.15, () => fire(origin, primary, { sparks: 0, ringSize: 80, duration: 0.6 }));
    },
    // Done: a tick draws itself, confetti cannons fire from both bottom corners and fireworks follow.
    complete() {
      const success = themeColor("--success");
      badge("check", "var(--success)");
      const floor = window.innerHeight - 8;
      const cannon = (x: number, angle: number) => fire({ x, y: floor }, CONFETTI[0], { sparks: 80, angle, cone: 0.8, spread: 9, gravity: 430, ring: false, colors: CONFETTI, duration: 2 });
      cannon(24, UP - 0.55);
      cannon(window.innerWidth - 24, UP + 0.55);
      const at = centre();
      for (const [delay, dx, dy] of [[0.35, -180, -90], [0.6, 170, -40], [0.85, 0, -130]] as const) {
        soon(delay, () => fire({ x: at.x + dx, y: at.y + dy }, success, { sparks: 46, spread: 2.4, gravity: 70, ringSize: 90, colors: CONFETTI, duration: 1.2 }));
      }
    },
    // A calm stop: two slow ripples and a few sparks drifting down.
    pause(origin) {
      const warning = themeColor("--warning");
      badge("pause", "var(--warning)");
      fire(origin, warning, { sparks: 12, spread: 0.6, gravity: 150, ringSize: 70, colors: [warning, WHITE], duration: 1.1 });
      soon(0.22, () => fire(origin, warning, { sparks: 0, ringSize: 120, duration: 1.1 }));
    },
    // Something new: a starburst where it was made and another in the middle of the page.
    create(origin) {
      const primary = themeColor("--primary");
      badge("plus", "var(--primary)");
      const sparkle: RGB[] = [CONFETTI[0], primary, WHITE];
      fire(origin, primary, { sparks: 40, spread: 2.2, gravity: 40, ringSize: 90, colors: sparkle, duration: 1 });
      soon(0.2, () => fire(centre(), primary, { sparks: 54, spread: 3, gravity: 60, ringSize: 150, colors: sparkle, duration: 1.2 }));
    },
    // Gone: grey dust falls away.
    delete(origin) {
      badge("trash", "var(--muted-foreground)");
      fire(origin, DUST[0], { sparks: 30, spread: 1.3, gravity: 260, ring: false, colors: DUST, duration: 1.1 });
    },
    // Something went wrong: red at the edges, and the dialog (or the page) shakes its head.
    error(origin) {
      const red = themeColor("--destructive");
      badge("cross", "var(--destructive)");
      const flash = add("tt-fx-flash", "var(--destructive)");
      track(gsap.timeline({ onComplete: () => flash.remove() })).to(flash, { opacity: 1, duration: 0.12 }).to(flash, { opacity: 0, duration: 0.6 });
      fire(origin, red, { sparks: 18, spread: 1.2, gravity: 120, ringSize: 70, colors: [red, WHITE], duration: 0.8 });
      const target = document.querySelector<HTMLElement>('[data-slot="dialog-content"], [data-slot="sheet-content"]') ?? document.getElementById("main");
      if (target) {
        const base = Number(adoptTranslate(target)?.x ?? gsap.getProperty(target, "x")) || 0;
        track(gsap.fromTo(target, { x: base - 12 }, { x: base, duration: 0.7, ease: "elastic.out(1.4, 0.22)", clearProps: "transform" }));
      }
    },
    // Any other success: a small green pop where it happened.
    success(origin) {
      const success = themeColor("--success");
      fire(origin, success, { sparks: 18, spread: 1.3, gravity: 50, ringSize: 64, colors: [success, WHITE], duration: 0.8 });
    },
  };

  return {
    play: (effect, origin) => effects[effect](origin ?? centre()),
    dispose() {
      live.forEach((animation) => animation.kill());
      layer.remove();
    },
  };
}
