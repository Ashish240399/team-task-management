"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Bot, Monitor, Moon, Sparkles, Sun, SunMoon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { companionEnabled, setCompanionEnabled } from "@/components/motion/companion-events";
import { GlassThemeSwitch } from "@/components/liquid-glass/glass-theme-switch";
import { alwaysAnimate, deviceReducesMotion, setAlwaysAnimate } from "@/components/motion/gsap";

export function ThemeSelector() {
  const { theme, setTheme } = useTheme();
  const [companion, setCompanion] = useState(true);
  const [deviceCalm, setDeviceCalm] = useState(false);
  const [animate, setAnimate] = useState(false);
  useEffect(() => {
    setCompanion(companionEnabled());
    setDeviceCalm(deviceReducesMotion());
    setAnimate(alwaysAnimate());
  }, []);
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button type="button" variant="ghost" size="icon" aria-label="Change theme"><SunMoon aria-hidden="true" /></Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="min-w-60">
      <DropdownMenuLabel>Appearance</DropdownMenuLabel>
      <GlassThemeSwitch />
      <DropdownMenuSeparator />
      <DropdownMenuRadioGroup aria-label="Theme" value={theme ?? "system"} onValueChange={setTheme}>
        <DropdownMenuRadioItem value="light"><Sun aria-hidden="true" />Light</DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="dark"><Moon aria-hidden="true" />Dark</DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="system"><Monitor aria-hidden="true" />System</DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
      <DropdownMenuSeparator />
      <DropdownMenuCheckboxItem checked={companion} onCheckedChange={(on) => { setCompanion(on); setCompanionEnabled(on); }}>
        <Bot aria-hidden="true" />Animated companion
      </DropdownMenuCheckboxItem>
      {/* This device asks for less motion, which switches every animation off; this brings them back here only. */}
      {deviceCalm && (
        <DropdownMenuCheckboxItem checked={animate} onCheckedChange={(on) => { setAnimate(on); setAlwaysAnimate(on); }}>
          <Sparkles aria-hidden="true" />Always animate
        </DropdownMenuCheckboxItem>
      )}
    </DropdownMenuContent>
  </DropdownMenu>;
}
