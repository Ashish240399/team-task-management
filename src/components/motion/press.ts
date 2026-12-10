import { adoptTranslate, gsap } from "./gsap";

/** Everything that should feel physical when pressed. */
export const PRESSABLE = '[data-slot="button"], [data-slot="switch"], [data-slot="checkbox"], [data-slot="tabs-trigger"], [data-slot="radio-group-item"], [role="tab"], [role="menuitem"], [role="menuitemradio"], [role="option"], nav a, [data-press]';
/** A finger may wobble this far (px) and still be tapping rather than scrolling. */
const TAP_SLOP = 10;

/** The live control under a press, if any. Disabled controls and drag handles do not count. */
export function pressable(target: EventTarget | null): HTMLElement | null {
  const el = (target as Element | null)?.closest?.<HTMLElement>(PRESSABLE);
  return !el || el.matches(':disabled, [aria-disabled="true"], [data-disabled]') || el.closest("[aria-roledescription]") ? null : el;
}

/**
 * Squeezes a control on press and springs it back on release. Drag handles are left alone so a
 * scale never fights a drag transform.
 */
export function startPress() {
  const down = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const el = pressable(event.target);
    if (!el || el.matches('[role^="menuitem"], [role="option"]')) return;

    adoptTranslate(el);
    gsap.to(el, { scale: 0.94, duration: 0.12, ease: "power2.out", overwrite: "auto" });
    const release = new AbortController();
    const up = () => {
      release.abort();
      gsap.to(el, { scale: 1, duration: 0.6, ease: "elastic.out(1.1, 0.45)", overwrite: "auto", clearProps: "transform" });
    };
    window.addEventListener("pointerup", up, { signal: release.signal });
    window.addEventListener("pointercancel", up, { signal: release.signal });
  };
  document.addEventListener("pointerdown", down, { capture: true, passive: true });
  return () => document.removeEventListener("pointerdown", down, { capture: true });
}

/**
 * Calls `onTap` for every deliberate press, anywhere on the page. A mouse press counts at once.
 * A finger or pen counts only when it lifts without having moved: on a touch screen every scroll
 * begins with a touch, and a swipe must not look like a press.
 */
export function startTaps(onTap: (x: number, y: number, target: EventTarget | null) => void) {
  let pending: { id: number; x: number; y: number; target: EventTarget | null } | null = null;
  const down = (event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary) return;
    if (event.pointerType === "mouse") onTap(event.clientX, event.clientY, event.target);
    else pending = { id: event.pointerId, x: event.clientX, y: event.clientY, target: event.target };
  };
  const up = (event: PointerEvent) => {
    if (pending?.id !== event.pointerId) return;
    const { x, y, target } = pending;
    pending = null;
    if (Math.hypot(event.clientX - x, event.clientY - y) <= TAP_SLOP) onTap(x, y, target);
  };
  // The browser cancels the pointer when it takes the gesture over for scrolling or zooming.
  const cancel = (event: PointerEvent) => { if (pending?.id === event.pointerId) pending = null; };
  const options = { capture: true, passive: true } as const;
  document.addEventListener("pointerdown", down, options);
  document.addEventListener("pointerup", up, options);
  document.addEventListener("pointercancel", cancel, options);
  return () => {
    document.removeEventListener("pointerdown", down, options);
    document.removeEventListener("pointerup", up, options);
    document.removeEventListener("pointercancel", cancel, options);
  };
}
