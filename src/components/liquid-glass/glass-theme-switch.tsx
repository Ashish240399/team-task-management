"use client";
import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { gsap, reducedMotion } from "@/components/motion/gsap";

const STARS = [[18, 12], [34, 30], [52, 10], [66, 26], [80, 14]] as const;

/**
 * A glass sun-and-moon switch at the top of the Appearance menu: the glass knob rolls across with
 * a spring, the capsule stretches as it goes, and the glow behind the knob turns from amber to
 * blue as stars come out. The Light, Dark and System items below it serve the keyboard and
 * screen readers, so the switch itself is a shortcut for the pointer.
 */
export function GlassThemeSwitch() {
  const { resolvedTheme, setTheme } = useTheme();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const dark = resolvedTheme === "dark";
  const track = useRef<HTMLButtonElement>(null);
  const placed = useRef(false);

  useEffect(() => {
    const el = track.current;
    if (!el || !ready) return;
    const knob = el.querySelector("[data-knob]"), stars = el.querySelectorAll("[data-star]"), words = el.querySelectorAll("[data-word]");
    const x = dark ? el.clientWidth - 8 - 48 : 0; // the track's width less its padding and the knob
    const instant = !placed.current || reducedMotion();
    placed.current = true;
    gsap.to(knob, { x, rotation: dark ? 360 : 0, duration: instant ? 0 : 0.75, ease: "back.out(1.4)" });
    gsap.to(stars, { autoAlpha: dark ? 1 : 0, scale: dark ? 1 : 0.3, duration: instant ? 0 : 0.4, stagger: instant ? 0 : 0.04 });
    gsap.to(words, { autoAlpha: (i: number) => (i === (dark ? 1 : 0) ? 1 : 0), duration: instant ? 0 : 0.3 });
    if (!instant) gsap.timeline().to(el, { scaleX: 1.06, scaleY: 0.94, duration: 0.18, ease: "power2.out" }).to(el, { scaleX: 1, scaleY: 1, duration: 0.6, ease: "elastic.out(1, 0.45)" });
  }, [dark, ready]);

  if (!ready) return null;
  return (
    <div className="px-1.5 pb-1.5 pt-0.5">
      <button
        ref={track}
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onClick={() => setTheme(dark ? "light" : "dark")}
        className="tt-glass-pill relative flex h-14 w-full items-center overflow-hidden rounded-full p-1"
      >
        <span data-glow aria-hidden="true" className="pointer-events-none absolute inset-0 transition-[background] duration-500" style={{ background: dark ? "radial-gradient(5rem 3rem at 80% 50%, rgb(79 125 255 / 0.35), transparent 70%)" : "radial-gradient(5rem 3rem at 20% 50%, rgb(255 176 32 / 0.35), transparent 70%)" }} />
        {STARS.map(([left, top]) => <i key={`${left}-${top}`} data-star className="absolute size-[3px] rounded-full bg-(--sky)" style={{ left: `${left}px`, top: `${top}px` }} />)}
        <span data-knob className="tt-glass-orb relative z-10 grid size-12 place-items-center rounded-full">
          {dark ? <Moon className="size-5 text-[#4f7dff]" /> : <Sun className="size-5 text-[#f59e0b]" />}
        </span>
        <span data-word className="absolute right-6 text-sm font-semibold">Light</span>
        <span data-word className="absolute left-6 text-sm font-semibold">Dark</span>
      </button>
    </div>
  );
}
