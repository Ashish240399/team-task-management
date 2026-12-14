"use client";
import { useRef, type ReactNode } from "react";
import { gsap, reducedMotion, useGSAP } from "./gsap";

/**
 * Leans its content a few degrees towards the pointer, like a card held under a light. Mouse only:
 * a finger covers what it touches, and the lean would fight scrolling.
 */
export function Tilt({ children, max = 5, className }: { children: ReactNode; max?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    const el = ref.current;
    if (!el || reducedMotion() || !window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) return;
    gsap.set(el, { transformPerspective: 900 });
    const turnY = gsap.quickTo(el, "rotationY", { duration: 0.5, ease: "power3.out" });
    const turnX = gsap.quickTo(el, "rotationX", { duration: 0.5, ease: "power3.out" });
    const move = (event: PointerEvent) => {
      const box = el.getBoundingClientRect();
      const dx = (event.clientX - (box.left + box.width / 2)) / box.width;
      const dy = (event.clientY - (box.top + box.height / 2)) / box.height;
      const inReach = Math.abs(dx) < 1.2 && Math.abs(dy) < 1.2;
      turnY(inReach ? dx * max : 0);
      turnX(inReach ? -dy * max : 0);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, { dependencies: [max] });
  return <div ref={ref} className={className}>{children}</div>;
}
