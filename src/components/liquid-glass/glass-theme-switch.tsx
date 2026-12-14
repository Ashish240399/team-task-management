"use client";
import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import { useGlass } from "./use-glass";

/** A smoked-glass sun-and-moon switch for the Appearance menu. Draws nothing where the glass cannot run. */
export function GlassThemeSwitch() {
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  const choose = useRef(setTheme);
  choose.current = setTheme;
  const startDark = useRef(dark);
  startDark.current = dark;
  const sync = useRef<((dark: boolean) => void) | null>(null);
  const { host, ready } = useGlass(({ themeSwitch }, el) => {
    const control = themeSwitch(el, { dark: startDark.current, onChange: (to) => choose.current(to ? "dark" : "light") });
    sync.current = control.set;
    return () => { sync.current = null; control.glass.destroy(); };
  }, []);
  // Choosing Light, Dark or System from the list below moves the knob too.
  useEffect(() => { sync.current?.(dark); }, [dark, ready]);
  return <div ref={host} aria-hidden="true" className={ready ? "lg mx-auto -my-3" : "hidden"} />;
}
