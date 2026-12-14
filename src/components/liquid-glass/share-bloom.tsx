"use client";
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Check, Link2, Mail, MessageSquareText, Send, Share2 } from "lucide-react";
import { toast } from "sonner";
import { copyText } from "@/lib/clipboard";
import { gsap, reducedMotion } from "@/components/motion/gsap";
import { cn } from "@/lib/utils";

type Target = { icon: typeof Link2; label: string; hint: string; run: () => Promise<string | null> };

/**
 * Share a project or task with a teammate: copy its link, copy a one-line summary with the link
 * (for chat), start an email, or hand it to the device's share sheet where there is one. The link
 * opens the page after sign-in, so it is for people on the team.
 *
 * Liquid glass, like the nav pill: the Share capsule melts into a glass panel below it and the
 * choices bud out of it one after another; when a choice works the capsule floods with colour and
 * says so ("Link copied"), then settles back.
 */
export function ShareBloom({ path, title, summary }: { path: string; title: string; summary: string }) {
  const targets = useMemo<Target[]>(() => {
    const url = () => new URL(path, window.location.origin).toString();
    const copied = async (text: string, done: string) => {
      if (await copyText(text)) return done;
      toast.error("Couldn’t copy: your browser blocked it. Copy the link from the address bar instead.");
      return null;
    };
    const list: Target[] = [
      { icon: Link2, label: "Copy link", hint: "To paste anywhere", run: () => copied(url(), "Link copied") },
      { icon: MessageSquareText, label: "Copy for chat", hint: "A short summary and the link", run: () => copied(`${summary}\n${url()}`, "Summary copied") },
      { icon: Mail, label: "Email", hint: "Opens a new email", run: async () => {
        window.location.href = `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(`${summary}\n\n${url()}`)}`;
        return "Email opened";
      } },
    ];
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      list.push({ icon: Send, label: "Share with an app", hint: "Your device’s share sheet", run: async () => {
        try { await navigator.share({ title, text: summary, url: url() }); return "Shared"; }
        catch { return null; } // Closing the share sheet is not an error worth reporting.
      } });
    }
    return list;
  }, [path, title, summary]);

  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const width = useRef(0);

  // The panel grows out of the capsule: it starts at the capsule's size and shape and springs to
  // its own, then each choice buds in.
  useLayoutEffect(() => {
    const el = panel.current, from = button.current;
    if (!open || !el || !from) return;
    const instant = reducedMotion();
    const rows = el.querySelectorAll("[role=menuitem]");
    // Open to whichever side has room.
    const box = from.getBoundingClientRect();
    const right = box.left + el.offsetWidth > window.innerWidth - 12;
    el.style.left = right ? "auto" : "0";
    el.style.right = right ? "0" : "auto";
    const tl = gsap.timeline();
    tl.fromTo(el, { width: from.offsetWidth, height: from.offsetHeight, borderRadius: 999, y: -from.offsetHeight - 8, autoAlpha: 0.4 }, {
      width: el.offsetWidth, height: el.offsetHeight, borderRadius: 20, y: 0, autoAlpha: 1,
      duration: instant ? 0 : 0.6, ease: "elastic.out(1, 0.75)", clearProps: "width,height,borderRadius",
    });
    tl.fromTo(rows, { autoAlpha: 0, y: -10, scale: 0.9 }, { autoAlpha: 1, y: 0, scale: 1, duration: instant ? 0 : 0.4, stagger: instant ? 0 : 0.05, ease: "back.out(2.4)", clearProps: "transform" }, instant ? 0 : 0.12);
    (rows[0] as HTMLElement | undefined)?.focus({ preventScroll: true });

    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside, true);
    return () => { tl.kill(); document.removeEventListener("pointerdown", outside, true); };
  }, [open]);

  // When a choice works the capsule widens to say so, springing like liquid, then narrows back.
  useLayoutEffect(() => {
    const el = button.current;
    if (!el || !width.current) return;
    const to = el.offsetWidth;
    gsap.fromTo(el, { width: width.current }, { width: to, duration: reducedMotion() ? 0 : 0.6, ease: "elastic.out(1, 0.7)", clearProps: "width" });
    width.current = 0;
  }, [done]);
  const flash = (text: string | null) => {
    width.current = button.current?.offsetWidth ?? 0;
    setDone(text);
  };

  const choose = (target: Target) => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
    void target.run().then((text) => {
      if (!text) return;
      flash(text);
      window.setTimeout(() => flash(null), 1600);
    });
  };
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") { setOpen(false); button.current?.focus(); return; }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const rows = [...(panel.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    rows[(at + (event.key === "ArrowDown" ? 1 : rows.length - 1)) % rows.length]?.focus();
  };

  return (
    <div ref={root} className="relative z-30 inline-flex" onKeyDown={keys}>
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "tt-glass-pill inline-flex h-8 items-center gap-1.5 overflow-hidden whitespace-nowrap rounded-full px-3.5 text-sm font-medium transition-colors duration-300",
          done && "tt-glass-pill-done",
        )}
      >
        {done ? <Check className="size-4" /> : <Share2 className="size-4" />}
        <span aria-live="polite">{done ?? "Share"}</span>
      </button>
      {open && (
        <div ref={panel} role="menu" aria-label="Share" className="tt-glass-panel absolute top-full mt-2 flex w-64 flex-col gap-0.5 overflow-hidden rounded-[20px] p-1.5">
          {targets.map((target) => (
            <button key={target.label} type="button" role="menuitem" onClick={() => choose(target)} className="group flex items-center gap-3 rounded-2xl px-2 py-1.5 text-left outline-none transition-colors hover:bg-(--glass-tint) focus-visible:bg-(--glass-tint)">
              <span className="tt-glass-orb grid size-9 shrink-0 place-items-center rounded-full text-primary transition-transform duration-300 group-hover:scale-110"><target.icon className="size-4" /></span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">{target.label}</span>
                <span className="block truncate text-xs text-muted-foreground">{target.hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
