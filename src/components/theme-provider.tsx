"use client";
import { ThemeProvider as NextThemes } from "next-themes";

/** BUG-63: follow the system light/dark setting (the dark palette already lives in globals.css). */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemes attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      {children}
    </NextThemes>
  );
}
