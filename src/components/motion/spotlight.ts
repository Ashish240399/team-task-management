/** Surfaces that catch the light: every card and every glass panel that reveals. */
const LIT = '[data-slot="card"], [data-reveal]';

/**
 * A soft light follows the pointer across whichever glass card it is over (the stylesheet draws
 * it from --mx / --my and fades it with :hover). Mouse only; one listener serves every page.
 */
export function startSpotlight() {
  if (!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) return () => {};
  let frame = 0;
  let last: PointerEvent | null = null;
  const place = () => {
    frame = 0;
    const card = (last?.target as Element | null)?.closest?.<HTMLElement>(LIT);
    if (!card || !last) return;
    const box = card.getBoundingClientRect();
    card.style.setProperty("--mx", `${last.clientX - box.left}px`);
    card.style.setProperty("--my", `${last.clientY - box.top}px`);
  };
  const move = (event: PointerEvent) => {
    last = event;
    frame ||= requestAnimationFrame(place);
  };
  document.addEventListener("pointermove", move, { passive: true });
  return () => {
    document.removeEventListener("pointermove", move);
    cancelAnimationFrame(frame);
  };
}
