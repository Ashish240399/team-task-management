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
  g.setTint("#3d5bd9");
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
    g.s.mix = on * 0.35;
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

export type ShareTarget = { icon: "link" | "mail" | "send" | "chat"; label: string; run: () => Promise<string | null> };

/**
 * Share Bloom: a small smoked-glass Share pill. Pressed, satellite orbs bud out of it on an arc,
 * one per way to share; picking one runs it, and on success the pill floods with colour and
 * confirms ("Link copied"). A failed share leaves the pill as it was (the caller says why).
 * Escape, a press elsewhere, or pressing the pill again closes it.
 */
export function shareBloom(el: HTMLElement, { targets, hex = "#1487c8" }: { targets: ShareTarget[]; hex?: string }) {
  const W = 300, H = 170, PW = 112, PH = 40, Y = H / 2 - PH / 2 - 6;
  const g = new Glass(el, { w: W, h: H });
  const [pill, ...orbs] = g.shapes;
  const n = Math.min(targets.length, orbs.length);
  Object.assign(pill, { y: Y, w: PW, h: PH });
  g.setTint(hex);
  const label = g.add("", 0, Y, "lg-share-label");
  const main = g.hit(0, Y, PW, PH, "Share");
  main.setAttribute("aria-haspopup", "true");
  // The orbs sit on an arc above the pill, from upper left round to upper right. Near the edge
  // of the screen (a phone, where Share is the first button in its row) the arc swings to the
  // side that has room, so every orb stays on screen.
  const ARCS = { both: [1.12, 1.88], right: [1.42, 1.98], left: [1.02, 1.58] } as const;
  const arc = (side: keyof typeof ARCS) => targets.slice(0, n).map((_, i) => {
    const [from, to] = ARCS[side];
    const a = Math.PI * (from + ((to - from) * i) / Math.max(1, n - 1));
    return [Math.cos(a) * 108, Y - 30 + Math.sin(a) * 64] as [number, number];
  });
  let pos = arc("both");
  const place = () => {
    const box = el.getBoundingClientRect(), centre = box.left + box.width / 2, room = 108 + 18 + 8;
    pos = arc(centre < room ? "right" : window.innerWidth - centre < room ? "left" : "both");
    buttons.forEach((b, i) => gsap.set(b, { x: pos[i][0], y: pos[i][1] }));
  };
  let open = false, busy = false;
  const toggle = (to: boolean) => {
    open = to;
    if (open) place();
    label.innerHTML = open ? `${ICON.x}<span>Close</span>` : `${ICON.share}<span>Share</span>`;
    main.setAttribute("aria-expanded", String(open));
    orbs.slice(0, n).forEach((o, i) => {
      gsap.killTweensOf(o);
      if (open) { Object.assign(o, { w: 36, h: 36, k: 1 }); g.track(gsap.to(o, { k: 30, duration: 0.15 })); }
      g.track(gsap.to(o, { x: open ? pos[i][0] : 0, y: open ? pos[i][1] : Y, duration: open ? 0.7 : 0.4, ease: open ? "back.out(1.5)" : "power3.in", delay: open ? i * 0.05 : 0, onComplete: () => { if (!open) o.w = 0; } }));
      g.track(gsap.to(o, { k: open ? 9 : 3, duration: 0.35, delay: open ? 0.3 : 0 }));
      g.track(gsap.to(buttons[i], { autoAlpha: open ? 1 : 0, duration: 0.2, delay: open ? 0.35 + i * 0.05 : 0 }));
    });
  };
  const buttons = targets.slice(0, n).map((target, i) => {
    const b = g.hit(pos[i][0], pos[i][1], 36, 36, target.label);
    b.innerHTML = ICON[target.icon];
    b.title = target.label;
    gsap.set(b, { autoAlpha: 0 });
    orbs[i].y = Y;
    b.addEventListener("click", () => {
      if (busy) return;
      busy = true;
      toggle(false);
      void target.run().then((done) => {
        if (done) g.done({ text: done, hex, hide: [label], hold: 1.4, then: () => { busy = false; } });
        else busy = false;
      }, () => { busy = false; });
    });
    return b;
  });
  toggle(false);
  main.addEventListener("click", () => { if (!busy) toggle(!open); });
  const outside = (event: PointerEvent) => { if (open && !el.contains(event.target as Node)) toggle(false); };
  const key = (event: KeyboardEvent) => { if (open && event.key === "Escape") { toggle(false); main.focus(); } };
  document.addEventListener("pointerdown", outside, true);
  document.addEventListener("keydown", key);
  return { glass: g, dispose() { document.removeEventListener("pointerdown", outside, true); document.removeEventListener("keydown", key); g.destroy(); } };
}
