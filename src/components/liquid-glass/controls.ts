import { gsap } from "@/components/motion/gsap";
import { Glass, ICON, rgb } from "./glass";

const { clamp } = gsap.utils;
const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/**
 * Press and hold: a molten fill advances across the pill with a bulging, trembling edge; let go
 * early and it drains away. Space or Enter held down works the same, and an activation that
 * arrives with no press at all (a screen reader's click) confirms straight away.
 */
export function holdToConfirm(el: HTMLElement, { label, done, hex = "#c0163c", duration = 1.4, onComplete }: { label: string; done: string; hex?: string; duration?: number; onComplete: () => void }) {
  const W = 256, H = 52, Y = 2, L = -W / 2;
  const g = new Glass(el, { w: 288, h: 104 });
  const [pill, wave] = g.shapes;
  Object.assign(pill, { y: Y, w: W, h: H });
  g.setTint(hex);
  g.s.mix = 1;
  const base = [g.add(ICON.trash, L + 28, Y), g.add("", L + 54, Y, "lg-div"), g.add(escape(label), 20, Y)];
  const pct = g.add("", 0, Y - 42, "lg-cap");
  const st = { p: 0 };
  let tween: gsap.core.Tween | undefined, locked = false, pressedAt = -Infinity;

  const draw = () => {
    const p = st.p, fx = L + W * p, live = p > 0.01 && p < 1;
    const tremor = Math.max(0, (p - 0.52) / 0.48) ** 3 * 2.1;
    const r = live ? H / 2 - 2 + Math.sin(p * Math.PI) * 7 : 0;
    g.s.edge = fx;
    g.s.line = live ? 1 : 0;
    Object.assign(wave, { x: clamp(L + H / 2, -L - H / 2, fx), y: Y + Math.sin(performance.now() / 14) * tremor, w: r * 2, h: r * 2, k: 1 + 21 * Math.min(1, Math.sin(p * Math.PI) * 4) });
    pct.textContent = `${Math.round(p * 100)}%`;
    gsap.set(pct, { x: fx, autoAlpha: live ? 1 : 0 });
  };
  draw();
  const finish = () => {
    locked = true;
    st.p = 1;
    draw();
    onComplete();
    g.done({ text: done, hex, hide: base, then: () => { st.p = 0; draw(); g.s.mix = 1; locked = false; } });
  };
  const down = () => {
    pressedAt = performance.now();
    if (locked) return;
    tween?.kill();
    tween = g.track(gsap.to(st, { p: 1, duration: duration * (1 - st.p), ease: "none", onUpdate: draw, onComplete: finish }));
  };
  const up = () => {
    if (locked) return;
    tween?.kill();
    tween = g.track(gsap.to(st, { p: 0, duration: 0.5, ease: "power3.out", onUpdate: draw }));
  };
  const hit = g.hit(0, Y, W, H, label);
  const held = (e: KeyboardEvent) => e.key === " " || e.key === "Enter";
  hit.addEventListener("pointerdown", (e) => { hit.setPointerCapture(e.pointerId); down(); });
  hit.addEventListener("pointerup", up);
  hit.addEventListener("pointercancel", up);
  hit.addEventListener("keydown", (e) => { if (held(e) && !e.repeat) down(); });
  hit.addEventListener("keyup", (e) => { if (held(e)) up(); });
  hit.addEventListener("click", () => { if (!locked && performance.now() - pressedAt > 3000) finish(); });
  return g;
}

/** A sun-and-moon switch: the knob travels, the pill stretches with it and the glow turns from amber to blue. */
export function themeSwitch(el: HTMLElement, { dark, onChange }: { dark: boolean; onChange: (dark: boolean) => void }) {
  const W = 196, H = 64, Y = 0, KX = W / 2 - 34;
  const g = new Glass(el, { w: 224, h: 104 });
  const [pill] = g.shapes;
  const LOOK = { light: ["Light", "#ffb020", ICON.sun], dark: ["Dark", "#4f7dff", ICON.moon] } as const;
  Object.assign(pill, { y: Y, w: W, h: H });
  g.setTint("#1b2c55");
  Object.assign(g.s, { glowY: Y, glowR: 58, glowA: 0.45 });
  const knob = g.add("", 0, Y, "lg-knob"), label = g.add("", 0, Y, "lg-big");
  const stars = g.add([[8, 10], [38, 2], [70, 30], [20, 42]].map(([x, y]) => `<i style="left:${x}px;top:${y}px"></i>`).join(""), -34, Y, "lg-stars");
  const btn = g.hit(0, Y, W, H, "Switch between light and dark");
  // The menu's own Light / Dark / System items serve the keyboard and screen readers.
  btn.tabIndex = -1;
  const st = { p: dark ? 1 : 0 };
  const draw = () => {
    const x = gsap.utils.interpolate(-KX, KX, st.p), on = clamp(0, 1, st.p);
    gsap.set(knob, { x, rotation: st.p * 360 });
    gsap.set(label, { x: -x * 0.72 });
    gsap.set(stars, { autoAlpha: on });
    g.s.glowX = x;
    g.s.mix = on * 0.6;
  };
  const apply = (to: boolean, duration: number) => {
    const [text, hex, icon] = LOOK[to ? "dark" : "light"];
    label.textContent = text;
    knob.innerHTML = icon;
    el.style.setProperty("--lg-knob", hex);
    g.track(gsap.to(g.glowCol, { ...rgb(hex), duration }));
  };
  apply(dark, 0);
  draw();
  const set = (to: boolean) => {
    if (to === dark) return;
    dark = to;
    g.track(gsap.to(st, { p: dark ? 1 : 0, duration: 0.75, ease: "back.out(1.4)", onUpdate: draw }));
    g.track(gsap.timeline().to(pill, { w: W + 20, h: H - 5, duration: 0.22, ease: "power2.out" }).to(pill, { w: W, h: H, duration: 0.6, ease: "elastic.out(1,.45)" }));
    g.track(gsap.delayedCall(0.2, apply, [dark, 0.4]));
  };
  btn.addEventListener("click", () => { set(!dark); onChange(dark); });
  return { glass: g, set };
}
