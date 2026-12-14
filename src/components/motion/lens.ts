import { gsap } from "./gsap";

/** Rows a pointer can run down: table rows and the rows of divided lists, on the page itself. */
const ROWS = "main tbody > tr, main .divide-y > *";

/**
 * One glass lens for every list and table: it springs to whichever row the pointer is over,
 * stretching as it sets off and settling as it lands, and brightens what is under it. Mouse only.
 * The lens is a single fixed element, so no table or list is changed to carry it.
 */
export function startRowLens() {
  if (!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) return () => {};
  const lens = document.createElement("div");
  lens.className = "tt-lens";
  lens.setAttribute("aria-hidden", "true");
  document.body.append(lens);
  gsap.set(lens, { autoAlpha: 0 });
  let row: HTMLElement | null = null;
  let last: PointerEvent | null = null;
  let frame = 0;

  const hide = () => {
    if (!row) return;
    row = null;
    gsap.to(lens, { autoAlpha: 0, duration: 0.2, overwrite: "auto" });
  };
  const place = () => {
    frame = 0;
    const next = (last?.target as Element | null)?.closest?.<HTMLElement>(ROWS) ?? null;
    if (next === row) return;
    if (!next) return hide();
    // A wide table scrolls sideways inside its frame: the lens covers only the visible part.
    const box = next.getBoundingClientRect();
    const clip = next.closest('[data-slot="table-container"], .overflow-x-auto, .overflow-auto')?.getBoundingClientRect();
    const left = Math.max(box.left, clip?.left ?? -Infinity), right = Math.min(box.right, clip?.right ?? Infinity);
    const to = { x: left + 4, y: box.top + 3, width: Math.max(0, right - left - 8), height: box.height - 6 };
    if (!row) {
      gsap.set(lens, to);
      gsap.to(lens, { autoAlpha: 1, duration: 0.2, overwrite: "auto" });
    } else {
      gsap.to(lens, { ...to, autoAlpha: 1, duration: 0.55, ease: "elastic.out(1, 0.8)", overwrite: "auto" });
      gsap.fromTo(lens, { scaleY: 1.18, scaleX: 0.99 }, { scaleY: 1, scaleX: 1, duration: 0.5, ease: "power3.out" });
    }
    row = next;
  };
  const move = (event: PointerEvent) => {
    last = event;
    frame ||= requestAnimationFrame(place);
  };
  // The lens is fixed to the window, so it lets go when the page moves under it.
  const scroll = () => hide();
  document.addEventListener("pointermove", move, { passive: true });
  document.addEventListener("pointerleave", hide);
  window.addEventListener("scroll", scroll, { passive: true, capture: true });
  return () => {
    document.removeEventListener("pointermove", move);
    document.removeEventListener("pointerleave", hide);
    window.removeEventListener("scroll", scroll, { capture: true });
    cancelAnimationFrame(frame);
    gsap.killTweensOf(lens);
    lens.remove();
  };
}

const LISTS = '[data-slot="tabs-list"]:not([data-variant="line"])';

/**
 * Every tab strip gets a glass lens that springs to the selected tab, in place of each tab
 * lighting up on its own. It follows the selection however it changes and re-measures when the
 * strip resizes.
 */
export function startTabLens() {
  const lenses = new Map<HTMLElement, HTMLElement>();
  const resize = new ResizeObserver((entries) => entries.forEach((entry) => sync(entry.target as HTMLElement, true)));

  function sync(list: HTMLElement, instant = false) {
    const tab = list.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    let lens = lenses.get(list);
    if (!lens) {
      lens = document.createElement("span");
      lens.className = "tt-tab-lens tt-dock-lens";
      lens.setAttribute("aria-hidden", "true");
      list.append(lens);
      lenses.set(list, lens);
      list.dataset.lens = "ready";
      resize.observe(list);
      instant = true;
    }
    if (!tab) return void gsap.set(lens, { autoAlpha: 0 });
    const to = { x: tab.offsetLeft, y: tab.offsetTop, width: tab.offsetWidth, height: tab.offsetHeight };
    if (instant) return void gsap.set(lens, { ...to, autoAlpha: 1 });
    gsap.to(lens, { ...to, autoAlpha: 1, duration: 0.6, ease: "elastic.out(1, 0.78)", overwrite: "auto" });
    gsap.fromTo(lens, { scaleX: 1.3, scaleY: 0.88 }, { scaleX: 1, scaleY: 1, duration: 0.55, ease: "power3.out" });
  }

  const scan = (root: ParentNode) => root.querySelectorAll<HTMLElement>(LISTS).forEach((list) => { if (!lenses.has(list)) sync(list); });
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes") {
        const list = (record.target as Element).closest<HTMLElement>(LISTS);
        if (list && (record.target as Element).getAttribute("aria-selected") === "true") sync(list);
        continue;
      }
      for (const node of record.addedNodes) {
        if (!(node instanceof HTMLElement) || node.classList.contains("tt-tab-lens")) continue;
        if (node.matches(LISTS) && !lenses.has(node)) sync(node);
        scan(node);
      }
    }
    for (const [list, lens] of lenses) if (!list.isConnected) { resize.unobserve(list); lens.remove(); lenses.delete(list); }
  });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-selected"] });
  scan(document);

  return () => {
    observer.disconnect();
    resize.disconnect();
    for (const [list, lens] of lenses) { gsap.killTweensOf(lens); lens.remove(); delete list.dataset.lens; }
    lenses.clear();
  };
}
