import { adoptTranslate, gsap } from "./gsap";

type Enter = (el: HTMLElement) => gsap.TweenVars;

/** Popper content grows out of its trigger: a menu below its button starts a little higher. */
const NUDGE: Record<string, [number, number]> = { bottom: [0, -8], top: [0, 8], left: [8, 0], right: [-8, 0] };
const popper: Enter = (el) => {
  const [x, y] = NUDGE[el.dataset.side ?? "bottom"] ?? [0, -8];
  return { opacity: 0, scale: 0.94, x, y, duration: 0.32, ease: "power3.out" };
};
const SHEET: Record<string, gsap.TweenVars> = { right: { xPercent: 100 }, left: { xPercent: -100 }, bottom: { yPercent: 100 }, top: { yPercent: -100 } };
const fade: Enter = () => ({ opacity: 0, duration: 0.35, ease: "power2.out" });

/** Entrances for every Radix surface, keyed by the data-slot the ui primitives set. */
const ENTER: Record<string, Enter> = {
  "dialog-overlay": fade,
  "sheet-overlay": fade,
  "dialog-content": () => ({ opacity: 0, scale: 0.9, y: 24, duration: 0.55, ease: "back.out(1.7)" }),
  "sheet-content": (el) => ({ ...SHEET[el.dataset.side ?? "right"], opacity: 0.4, duration: 0.6, ease: "expo.out" }),
  "popover-content": popper,
  "dropdown-menu-content": popper,
  "dropdown-menu-sub-content": popper,
  "select-content": popper,
  "tabs-content": () => ({ opacity: 0, y: 8, duration: 0.35, ease: "power2.out" }),
  // The running-timer bar drops in when work starts.
  "timer-bar": () => ({ opacity: 0, y: -22, duration: 0.6, ease: "back.out(1.8)" }),
};
/** Offsets an entrance from wherever the element's own CSS translate puts it. */
function withOwnTranslate(el: HTMLElement, vars: gsap.TweenVars): gsap.TweenVars {
  const base = adoptTranslate(el);
  if (!base) return vars;
  return { ...vars, x: Number(base.x ?? 0) + Number(vars.x ?? 0), y: Number(base.y ?? 0) + Number(vars.y ?? 0) };
}

const OVERLAYS = Object.keys(ENTER).map((slot) => `[data-slot="${slot}"]`).join(",");
const CARDS = '[data-slot="card"], [data-reveal]';
const MAX_STAGGERED = 30;

/**
 * Watches the page for new cards, dialogs, sheets, menus and tab panels and animates each in once.
 * One observer covers every screen, so no page needs its own animation code, and server-streamed
 * content animates when it actually arrives rather than when the route starts.
 */
export function startReveals() {
  const seen = new WeakSet<Element>();
  let cards: HTMLElement[] = [];
  let overlays: HTMLElement[] = [];
  let frame = 0;

  const collect = (node: HTMLElement) => {
    for (const el of [node, ...node.querySelectorAll<HTMLElement>(`${OVERLAYS},${CARDS}`)]) {
      if (seen.has(el)) continue;
      if (el.matches(OVERLAYS)) { seen.add(el); overlays.push(el); }
      else if (el.matches(CARDS)) { seen.add(el); cards.push(el); }
    }
  };

  const flush = () => {
    frame = 0;
    for (const el of overlays) {
      if (el.isConnected) gsap.from(el, { ...withOwnTranslate(el, ENTER[el.dataset.slot!](el)), clearProps: "opacity,transform" });
    }
    overlays = [];
    // Cards inside a dialog ride in with the dialog; cards off screen are not worth a tween.
    const height = window.innerHeight;
    const visible = cards.filter((el) => {
      if (!el.isConnected || el.parentElement?.closest(OVERLAYS)) return false;
      const box = el.getBoundingClientRect();
      return box.bottom > 0 && box.top < height;
    }).slice(0, MAX_STAGGERED);
    cards = [];
    if (visible.length) {
      gsap.from(visible, {
        opacity: 0, y: 18, scale: 0.985, duration: 0.6, ease: "power3.out",
        stagger: Math.min(0.05, 0.5 / visible.length), clearProps: "opacity,transform",
      });
    }
  };
  const schedule = () => { frame ||= requestAnimationFrame(flush); };

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) if (node instanceof HTMLElement) collect(node);
    }
    if (cards.length || overlays.length) schedule();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  // What is already on screen stays put; only what arrives from now on animates.
  for (const el of document.body.querySelectorAll(`${OVERLAYS},${CARDS}`)) seen.add(el);

  return () => { observer.disconnect(); cancelAnimationFrame(frame); };
}
