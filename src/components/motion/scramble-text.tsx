"use client";
import { Fragment, useEffect, useRef } from "react";
import { reducedMotion } from "./gsap";

const GLYPHS = "abcdefghijklmnopqrstuvwxyz*#%&!?";
/** Letters within this many pixels of the pointer scramble. */
const REACH = 70;

/**
 * A headline whose letters scramble into place when it appears and again as the pointer brushes
 * past them. Screen readers get the plain text; with motion reduced the text never changes.
 * `accent` words (whole words from `text`) take the accent colour.
 */
export function ScrambleText({ text, accent = [], className }: { text: string; accent?: string[]; className?: string }) {
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el || reducedMotion()) return;
    const letters = [...el.querySelectorAll<HTMLElement>("[data-letter]")];
    const busy = new WeakSet<HTMLElement>();
    const timers = new Set<number>();
    const later = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => { timers.delete(id); fn(); }, ms);
      timers.add(id);
    };
    const scramble = (letter: HTMLElement, duration: number) => {
      if (busy.has(letter)) return;
      busy.add(letter);
      const real = letter.dataset.letter!;
      const end = performance.now() + duration;
      const tick = () => {
        if (performance.now() > end) {
          letter.textContent = real;
          letter.style.color = "";
          busy.delete(letter);
          return;
        }
        letter.textContent = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
        letter.style.color = Math.random() < 0.3 ? "var(--pop)" : "";
        later(tick, 45);
      };
      tick();
    };
    const near = (event: PointerEvent) => {
      for (const letter of letters) {
        const box = letter.getBoundingClientRect();
        if (Math.hypot(box.left + box.width / 2 - event.clientX, box.top + box.height / 2 - event.clientY) < REACH) scramble(letter, 350 + Math.random() * 300);
      }
    };
    let cancelled = false;
    void (document.fonts?.ready ?? Promise.resolve()).then(() => {
      if (!cancelled) letters.forEach((letter, i) => later(() => scramble(letter, 500), i * 28));
    });
    el.addEventListener("pointermove", near, { passive: true });
    return () => {
      cancelled = true;
      timers.forEach((id) => clearTimeout(id));
      el.removeEventListener("pointermove", near);
      for (const letter of letters) { letter.textContent = letter.dataset.letter!; letter.style.color = ""; }
    };
  }, [text]);

  const words = text.split(" ");
  return (
    <span ref={host} className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((word, w) => (
          // Each word stays whole across a line break; each letter keeps its place while it scrambles.
          <Fragment key={w}>
            <span className={accent.includes(word) ? "inline-block whitespace-nowrap text-pop" : "inline-block whitespace-nowrap"}>
              {[...word].map((letter, l) => <span key={l} data-letter={letter} className="inline-block min-w-[0.18em]">{letter}</span>)}
            </span>
            {w < words.length - 1 && " "}
          </Fragment>
        ))}
      </span>
    </span>
  );
}
