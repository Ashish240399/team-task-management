"use client";
import { useEffect, useRef, useState, type DependencyList } from "react";
import { reducedMotion } from "@/components/motion/gsap";

type Controls = typeof import("./controls");

/**
 * Mounts a smoked-glass control into the returned ref once Three.js has loaded. `ready` stays
 * false when WebGL is unavailable or motion is reduced, so the caller keeps its plain control.
 * `mount` returns the cleanup for whatever it created.
 */
export function useGlass(mount: (controls: Controls, el: HTMLDivElement) => () => void, deps: DependencyList) {
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (reducedMotion()) return;
    let disposed = false;
    let cleanup: (() => void) | undefined;
    void import("./controls").then((controls) => {
      const el = host.current;
      if (disposed || !el) return;
      try {
        cleanup = mount(controls, el);
        setReady(true);
      } catch { /* No WebGL: the plain control stays. */ }
    }).catch(() => { /* The plain control stays. */ });
    return () => { disposed = true; cleanup?.(); setReady(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { host, ready };
}
