"use client";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { gsap } from "@/components/motion/gsap";

const HOLD_SECONDS = 1.4;

/**
 * The last step of a permanent delete: a glass capsule that has to be held until it fills. Red
 * liquid rises across it from the left, its edge bulging as it moves; let go early and it drains
 * away. Space or Enter held down works the same, and an activation with no press at all (a screen
 * reader's click) confirms straight away.
 */
export function HoldToDelete({ label, pending, onConfirm }: { label: string; pending: boolean; onConfirm: () => void }) {
  const host = useRef<HTMLButtonElement>(null);
  const confirm = useRef(onConfirm);
  confirm.current = onConfirm;
  const state = useRef({ p: 0 });
  const tween = useRef<gsap.core.Tween | null>(null);
  const pressedAt = useRef(-Infinity);
  const [p, setP] = useState(0);
  const [fired, setFired] = useState(false);

  useEffect(() => () => { tween.current?.kill(); }, []);
  useEffect(() => { if (!pending) setFired(false); }, [pending]);

  const draw = () => {
    const el = host.current;
    if (!el) return;
    const v = state.current.p;
    el.style.setProperty("--p", String(v));
    // The edge of the liquid swells in the middle of the hold and settles as it fills.
    el.style.setProperty("--bulge", String(Math.sin(v * Math.PI)));
    setP(Math.round(v * 100));
  };
  const finish = () => {
    setFired(true);
    confirm.current();
    gsap.to(state.current, { p: 0, duration: 0.6, delay: 0.4, ease: "power3.out", onUpdate: draw });
  };
  const down = () => {
    pressedAt.current = performance.now();
    if (fired || pending) return;
    tween.current?.kill();
    const left = HOLD_SECONDS * (1 - state.current.p);
    tween.current = gsap.to(state.current, { p: 1, duration: left, ease: "none", onUpdate: draw, onComplete: finish });
  };
  const up = () => {
    if (fired || pending || state.current.p >= 1) return;
    tween.current?.kill();
    tween.current = gsap.to(state.current, { p: 0, duration: 0.45, ease: "power3.out", onUpdate: draw });
  };
  const held = (event: KeyboardEvent) => event.key === " " || event.key === "Enter";

  const busy = fired || pending;
  const text = busy ? "Deleting…" : p > 0 ? `Keep holding · ${p}%` : "Hold to delete";
  return (
    <button
      ref={host}
      type="button"
      aria-label={label}
      aria-busy={busy}
      disabled={busy}
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); down(); }}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={(event) => { if (held(event)) { event.preventDefault(); if (!event.repeat) down(); } }}
      onKeyUp={(event) => { if (held(event)) up(); }}
      onClick={() => { if (!busy && performance.now() - pressedAt.current > 3000) finish(); }}
      className="tt-glass-pill tt-hold relative h-10 w-52 touch-none select-none overflow-hidden rounded-full text-sm font-medium"
    >
      <span aria-hidden="true" className="tt-hold-fill" />
      <span className="relative z-10 flex items-center justify-center gap-2 text-destructive">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}{text}
      </span>
      {/* The same words in white, shown only where the liquid has reached. */}
      <span aria-hidden="true" className="tt-hold-over absolute inset-0 z-20 flex items-center justify-center gap-2 text-white">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}{text}
      </span>
    </button>
  );
}
