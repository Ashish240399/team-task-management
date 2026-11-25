"use client";
import { ThemeProvider as NextThemes } from "next-themes";

/** Follow the system until the user picks a theme; next-themes persists explicit choices. */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemes attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      {children}
    </NextThemes>
  );
}
