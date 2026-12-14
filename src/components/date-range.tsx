"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addDays, weekday } from "@/lib/domain/capacity";

export function presets(today: string) {
  const monday = addDays(today, -((weekday(today) + 6) % 7));
  const monthStart = `${today.slice(0, 7)}-01`;
  return [
    { label: "This week", from: monday, to: addDays(monday, 6) },
    { label: "Last week", from: addDays(monday, -7), to: addDays(monday, -1) },
    { label: "This month", from: monthStart, to: today },
    { label: "Last 30 days", from: addDays(today, -29), to: today },
  ];
}

export function DateRangePicker({ from, to, today }: { from: string; to: string; today: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const go = (f: string, t: string) => {
    const q = new URLSearchParams(sp.toString());
    q.set("from", f);
    q.set("to", t);
    router.push(`${pathname}?${q}`);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex w-full min-w-0 items-center gap-1 sm:w-auto">
        <Input type="date" aria-label="From" className="h-10 w-0 flex-1 sm:w-38 sm:flex-none" value={from} max={to} onChange={(e) => e.target.value && go(e.target.value, to)} />
        <span className="text-muted-foreground">–</span>
        <Input type="date" aria-label="To" className="h-10 w-0 flex-1 sm:w-38 sm:flex-none" value={to} min={from} onChange={(e) => e.target.value && go(from, e.target.value)} />
      </div>
      <div className="flex flex-wrap gap-1">
        {presets(today).map((p) => (
          <Button key={p.label} size="sm" variant={p.from === from && p.to === to ? "secondary" : "ghost"} onClick={() => go(p.from, p.to)}>{p.label}</Button>
        ))}
      </div>
    </div>
  );
}
