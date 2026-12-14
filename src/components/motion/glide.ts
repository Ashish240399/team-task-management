"use client";
import { useRef, type RefObject } from "react";
import { gsap, reducedMotion, useGSAP } from "./gsap";

/**
 * Glides a highlight pill to whichever link inside `container` is the current page, and pops that
 * link's icon. The first placement is instant; after that each change of `current` animates.
 * `axis` is the direction the links are laid out in; `inset` shrinks the pill within the link
 * (0.25 leaves a quarter free on each side).
 */
export function useGlide(container: RefObject<HTMLElement | null>, pill: RefObject<HTMLElement | null>, current: string | undefined, axis: "x" | "y" = "y", inset = 0) {
  const placed = useRef(false);
  useGSAP(() => {
    const host = container.current;
    const el = pill.current;
    if (!host || !el) return;
    // From here the pill is the highlight; links drop their own background (see SideLink).
    host.dataset.glide = "ready";
    const target = host.querySelector<HTMLElement>('[aria-current="page"]');
    if (!target) {
      gsap.set(el, { opacity: 0 });
      placed.current = false;
      return;
    }
    const box = axis === "y"
      ? { y: target.offsetTop, height: target.offsetHeight }
      : { x: target.offsetLeft + target.offsetWidth * inset, width: target.offsetWidth * (1 - inset * 2) };
    if (!placed.current || reducedMotion()) {
      gsap.set(el, { ...box, opacity: 1 });
      placed.current = true;
      return;
    }
    const stretch = axis === "y" ? "scaleY" : "scaleX";
    gsap.to(el, { ...box, opacity: 1, duration: 0.6, ease: "elastic.out(1, 0.78)", overwrite: "auto" });
    // The pill stretches as it sets off and settles as it lands.
    gsap.fromTo(el, { [stretch]: 1.35 }, { [stretch]: 1, duration: 0.55, ease: "power3.out" });
    const icon = target.querySelector("svg");
    if (icon) gsap.fromTo(icon, { scale: 0.4, rotate: -30 }, { scale: 1, rotate: 0, duration: 0.7, ease: "back.out(3.2)", clearProps: "transform" });
  }, { dependencies: [current, axis, inset] });
}

/** Every page in navigation order (the bar's pages, then the menu's), so a new page knows whether it was reached by going forward or back. */
let navOrder: string[] = [];
export function setNavOrder(hrefs: string[]) { navOrder = hrefs; }
let lastIndex = -1;
let lastAnswer: { pathname: string; step: -1 | 0 | 1 } | null = null;

/** 1 when `pathname` is further along the navigation than the page before it, -1 when above, 0 when unknown. */
export function navStep(pathname: string): -1 | 0 | 1 {
  // The same page asking twice (React re-running an effect) gets the same answer.
  if (lastAnswer?.pathname === pathname) return lastAnswer.step;
  const hrefs = navOrder;
  const best = hrefs.filter((href) => pathname === href || pathname.startsWith(`${href}/`)).sort((a, b) => b.length - a.length)[0];
  const index = best ? hrefs.indexOf(best) : -1;
  const step = lastIndex < 0 || index < 0 || index === lastIndex ? 0 : index > lastIndex ? 1 : -1;
  if (index >= 0) lastIndex = index;
  lastAnswer = { pathname, step };
  return step;
}
