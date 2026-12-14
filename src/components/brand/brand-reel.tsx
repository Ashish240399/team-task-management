"use client";
import { useRef } from "react";
import { BarChart3, CalendarRange, TestTube2, Timer } from "lucide-react";
import { gsap, reducedMotion, useGSAP } from "@/components/motion/gsap";

const COLUMNS = [
  { label: "To do", className: "bg-(--mist) text-(--ink)" },
  { label: "In progress", className: "bg-(--sky) text-(--ink)" },
  { label: "In QA", className: "bg-(--navy) text-(--mist)" },
  { label: "Done", className: "bg-pop text-pop-foreground" },
];
const STRIP = [
  { label: "Sprints", icon: CalendarRange, className: "bg-(--ink) text-(--mist)" },
  { label: "Timers", icon: Timer, className: "bg-pop text-pop-foreground" },
  { label: "QA", icon: TestTube2, className: "bg-white text-(--ink)" },
  { label: "Reports", icon: BarChart3, className: "bg-(--navy) text-(--mist)" },
];
const BENTO = ["bg-pop", "bg-(--ink)", "bg-(--sky)", "bg-(--navy)", "bg-white", "bg-(--sky)", "bg-(--navy)", "bg-pop", "bg-(--ink)", "bg-white", "bg-(--navy)", "bg-(--sky)", "bg-(--ink)", "bg-pop", "bg-(--navy)"];

const scene = "absolute inset-0 overflow-hidden";

/**
 * A short looping brand film for the sign-in screen: hard cuts between the mark, the day's three
 * verbs, a board, a running clock and the wordmark, all on one GSAP timeline. Sizes are in
 * container units so it scales with its frame. With motion reduced it rests on the wordmark.
 */
export function BrandReel({ className }: { className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    if (reducedMotion()) return;
    const tl = gsap.timeline({ repeat: -1, defaults: { ease: "power3.out" } });
    let at = 0;
    /** Hard cut: show one scene for `seconds`, playing `inner` from the moment it appears. */
    const cut = (name: string, seconds: number, inner?: (start: number, seconds: number) => void) => {
      const el = `[data-scene="${name}"]`;
      tl.set(el, { visibility: "visible" }, at);
      inner?.(at, seconds);
      at += seconds;
      tl.set(el, { visibility: "hidden" }, at);
    };
    tl.set('[data-scene="end"]', { visibility: "hidden" }, 0);
    cut("mark", 0.7, (t) => tl.from('[data-scene="mark"] [data-tile]', { scale: 0.55, rotation: -25, duration: 0.55 }, t));
    cut("wipe", 0.4, (t, d) => tl.from('[data-scene="wipe"] i', { scaleX: 0, duration: d, ease: "power2.inOut" }, t));
    cut("words", 1.5, (t) => tl.from('[data-scene="words"] [data-line]', { y: 26, opacity: 0, duration: 0.28, stagger: 0.32 }, t));
    cut("columns", 0.9, (t) => tl.from('[data-scene="columns"] > div', { yPercent: 100, duration: 0.4, stagger: 0.07 }, t));
    cut("clock", 0.8, (t, d) => tl.fromTo('[data-scene="clock"] [data-digits]', { xPercent: 4 }, { xPercent: -6, duration: d, ease: "none" }, t)
      .from('[data-scene="clock"] b', { xPercent: 60, duration: 0.35 }, t));
    cut("strip", 1, (t, d) => tl.fromTo('[data-scene="strip"] [data-strip]', { xPercent: 12 }, { xPercent: -38, duration: d, ease: "power1.inOut" }, t));
    cut("bento", 0.7, (t) => tl.from('[data-scene="bento"] > div', { scale: 0, duration: 0.3, stagger: { each: 0.018, from: "random" } }, t));
    cut("end", 2.2, (t) => tl.from('[data-scene="end"] [data-tile]', { rotation: -180, scale: 0, duration: 0.7, ease: "back.out(1.6)" }, t)
      .from('[data-scene="end"] [data-word]', { x: -30, opacity: 0, duration: 0.5 }, t + 0.18));
  }, { scope: root });

  return (
    <div ref={root} aria-hidden="true" className={className}>
      <div className="rounded-[1.4rem] bg-(--ink) p-1.5 shadow-[0_40px_80px_-30px_var(--board-shadow),inset_0_1px_0_0_rgb(255_255_255/0.14)] ring-1 ring-white/10">
        <div className="relative aspect-16/10 overflow-hidden rounded-2xl bg-(--ink) text-(--mist) @container">
          <div data-scene="mark" className={`${scene} invisible grid place-items-center bg-[radial-gradient(circle_at_50%_50%,var(--navy),var(--ink)_72%)]`}>
            <span data-tile className="grid size-[24cqw] place-items-center rounded-[5.5cqw] bg-pop text-pop-foreground shadow-[0_3cqw_8cqw_rgb(0_0_0/0.5)]"><Timer className="size-[13cqw]" strokeWidth={1.6} /></span>
          </div>
          <div data-scene="wipe" className={`${scene} invisible bg-(--ink)`}><i className="absolute inset-0 origin-left bg-pop" /></div>
          <div data-scene="words" className={`${scene} invisible flex flex-col justify-center bg-(--ink) pl-[10cqw] font-display text-[10.5cqw] leading-[1.08]`}>
            <span data-line>Plan the sprint.</span>
            <span data-line>Start the timer.</span>
            <span data-line className="text-pop">Ship it.</span>
          </div>
          <div data-scene="columns" className={`${scene} invisible flex bg-(--ink)`}>
            {COLUMNS.map((column) => <div key={column.label} className={`flex-1 p-[2.4cqw] text-[2.6cqw] font-medium ${column.className}`}>{column.label}</div>)}
          </div>
          <div data-scene="clock" className={`${scene} invisible bg-(--mist) text-(--ink)`}>
            <span data-digits className="absolute inset-y-0 left-[3cqw] flex items-center whitespace-nowrap text-[31cqw] font-medium tracking-[-0.06em] tabular-nums">07<b className="inline-block font-medium text-(--navy)">:42</b></span>
          </div>
          <div data-scene="strip" className={`${scene} invisible bg-(--mist)`}>
            <div data-strip className="absolute inset-y-[14%] left-0 flex gap-[1.6cqw]">
              {STRIP.map(({ label, icon: Icon, className: tone }) => (
                <div key={label} className={`flex w-[38cqw] flex-none flex-col justify-between p-[3.2cqw] font-display text-[7cqw] leading-none ${tone}`}><Icon className="size-[7cqw]" strokeWidth={1.6} />{label}</div>
              ))}
            </div>
          </div>
          <div data-scene="bento" className={`${scene} invisible grid grid-cols-5 grid-rows-3 gap-[0.8cqw] bg-(--mist) p-[0.8cqw]`}>
            {BENTO.map((tone, i) => <div key={i} className={tone} />)}
          </div>
          <div data-scene="end" className={`${scene} flex items-center justify-center gap-[3.5cqw] bg-[radial-gradient(circle_at_50%_50%,var(--navy),var(--ink)_75%)]`}>
            <span data-tile className="grid size-[14cqw] place-items-center rounded-[3.4cqw] bg-pop text-pop-foreground shadow-[0_2cqw_6cqw_rgb(0_0_0/0.45)]"><Timer className="size-[8cqw]" strokeWidth={1.7} /></span>
            <span data-word className="font-display text-[12cqw] leading-none">TeamTrack</span>
          </div>
        </div>
      </div>
    </div>
  );
}
