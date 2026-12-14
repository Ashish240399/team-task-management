"use client";
import { useEffect, useRef, type RefObject } from "react";
import { gsap, reducedMotion } from "./gsap";

/**
 * The 3D push-over menu: opening it tilts the whole app aside in perspective, like a card swung
 * on its left edge, and the menu behind it fades up link by link. Any press on the tilted app
 * (or Escape) closes it.
 *
 * While pushed, the app is a fixed, viewport-sized card scrolled to where the page was, so it
 * tilts as one sheet instead of a document-tall strip; closing restores the page scroll.
 */
export function usePushDrawer(app: RefObject<HTMLElement | null>, layer: RefObject<HTMLElement | null>, open: boolean, onClose: () => void, resetScroll: unknown) {
  const scroll = useRef(0);
  const pushed = useRef(false);
  const close = useRef(onClose);
  close.current = onClose;
  // A new page starts at its top, not where the last one was scrolled to.
  useEffect(() => { scroll.current = 0; }, [resetScroll]);

  useEffect(() => {
    const card = app.current, menu = layer.current;
    if (!card || !menu) return;
    const instant = reducedMotion();
    const links = menu.querySelectorAll("nav a, [data-drawer-item]");
    if (open) {
      if (!pushed.current) {
        scroll.current = window.scrollY;
        card.classList.add("tt-pushed");
        card.scrollTop = scroll.current;
        pushed.current = true;
      }
      gsap.set(card, { transformPerspective: 1400, transformOrigin: "0% 50%" });
      // On a phone the card keeps a strip of itself on screen, as the menu takes two thirds of the width.
      gsap.to(card, { x: Math.min(296, window.innerWidth * 0.7), scale: window.innerWidth < 768 ? 0.82 : 0.86, rotationY: -14, borderRadius: 28, duration: instant ? 0 : 1, ease: "elastic.out(1, 0.8)", overwrite: true });
      gsap.to(menu, { autoAlpha: 1, duration: instant ? 0 : 0.3, overwrite: true });
      gsap.fromTo(links, { autoAlpha: 0, x: -18 }, { autoAlpha: 1, x: 0, duration: instant ? 0 : 0.45, stagger: instant ? 0 : 0.03, delay: instant ? 0 : 0.1, ease: "power3.out", overwrite: true, clearProps: "transform" });
      menu.querySelector<HTMLElement>('nav a[aria-current="page"], nav a')?.focus({ preventScroll: true });

      // Any press on the tilted app closes the menu instead of reaching the page.
      const swallow = (event: Event) => { event.preventDefault(); event.stopPropagation(); close.current(); };
      const key = (event: KeyboardEvent) => { if (event.key === "Escape") close.current(); };
      card.addEventListener("click", swallow, true);
      window.addEventListener("keydown", key);
      return () => {
        card.removeEventListener("click", swallow, true);
        window.removeEventListener("keydown", key);
      };
    }
    if (!pushed.current) return;
    const settle = () => {
      card.classList.remove("tt-pushed");
      gsap.set(card, { clearProps: "transform,transformPerspective,transformOrigin,borderRadius" });
      pushed.current = false;
      window.scrollTo(0, scroll.current);
    };
    gsap.to(menu, { autoAlpha: 0, duration: instant ? 0 : 0.25, overwrite: true });
    gsap.to(card, { x: 0, scale: 1, rotationY: 0, borderRadius: 0, duration: instant ? 0 : 0.55, ease: "power3.inOut", overwrite: true, onComplete: settle });
  }, [open, app, layer]);

  // Leaving the screen mid-tilt must not leave the page stuck as a card.
  useEffect(() => () => {
    const card = app.current;
    if (card) { gsap.killTweensOf(card); card.classList.remove("tt-pushed"); }
  }, [app]);
}

/**
 * The mirror of the 3D menu, for side panels (ui/side-panel.tsx): while a panel is open on a wide
 * screen, the app swings aside on its right edge so the panel slides in over it, like "More" does
 * from the other side. Phones and tablets get the panel full width instead, so the app stays put.
 */
export function usePanelPush(open: boolean) {
  useEffect(() => {
    if (!open || typeof window === "undefined" || window.innerWidth < 1024) return;
    const card = document.querySelector<HTMLElement>("[data-app-card]");
    // The menu (or another panel) already holds the app aside.
    if (!card || card.classList.contains("tt-pushed")) return;
    const instant = reducedMotion();
    const scroll = window.scrollY;
    card.classList.add("tt-pushed", "tt-pushed-right");
    card.scrollTop = scroll;
    gsap.set(card, { transformPerspective: 1400, transformOrigin: "100% 50%" });
    gsap.to(card, { x: 0, scale: 0.9, rotationY: 12, borderRadius: 28, duration: instant ? 0 : 0.9, ease: "elastic.out(1, 0.85)", overwrite: true });
    return () => {
      const settle = () => {
        card.classList.remove("tt-pushed", "tt-pushed-right");
        gsap.set(card, { clearProps: "transform,transformPerspective,transformOrigin,borderRadius" });
        window.scrollTo(0, scroll);
      };
      if (!card.isConnected) return settle();
      gsap.to(card, { x: 0, scale: 1, rotationY: 0, borderRadius: 0, duration: instant ? 0 : 0.5, ease: "power3.inOut", overwrite: true, onComplete: settle });
    };
  }, [open]);
}
