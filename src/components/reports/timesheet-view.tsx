"use client";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { CsvButton } from "@/components/csv-button";
import { formatDuration } from "@/lib/domain/time";
import { weekday } from "@/lib/domain/capacity";
import { cn } from "@/lib/utils";
import type { buildTimesheet } from "@/lib/domain/timesheet";

type TS = ReturnType<typeof buildTimesheet>;
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const short = (m: number) => (m ? (m % 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}` : `${m / 60}h`) : "");

/** RPT-3: people × days. Click a cell to open that day's report. */
export function TimesheetView({ ts, isAdmin }: { ts: TS; isAdmin: boolean }) {
  const csv = [["Person", ...ts.days, "Total (h)", "Capacity (h)"], ...ts.rows.map((r) => [r.name, ...r.cells.map((c) => +(c.minutes / 60).toFixed(2)), +(r.totalMin / 60).toFixed(2), r.capacityMin / 60]), ["Total", ...ts.dayTotals.map((m) => +(m / 60).toFixed(2)), +(ts.grandTotal / 60).toFixed(2), ""]];
  return (
    <div className="space-y-3">
      <div className="flex justify-end"><CsvButton filename={`timesheet-${ts.days[0]}-${ts.days.at(-1)}.csv`} rows={csv} /></div>
      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b bg-muted/40">
                <th className="sticky left-0 z-10 bg-muted/40 px-3 py-2 text-left font-medium backdrop-blur">Person</th>
                {ts.days.map((d) => (
                  <th key={d} className={cn("min-w-14 px-2 py-2 text-center text-xs font-medium", (weekday(d) === 0 || weekday(d) === 6) && "text-muted-foreground")}>
                    {DOW[weekday(d)]}<span className="block font-normal text-muted-foreground">{d.slice(8)}</span>
                  </th>
                ))}
                <th className="px-3 py-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {ts.rows.map((r) => (
                <tr key={r.userId} className="border-b">
                  <td className="sticky left-0 z-10 bg-card px-3 py-2 font-medium">{r.name}</td>
                  {r.cells.map((c) => (
                    <td key={c.date} className={cn("px-1 py-1 text-center tabular-nums", c.short && "bg-destructive/10 text-destructive", !c.capacityMin && "bg-muted/30 text-muted-foreground")}>
                      <Link href={`/reports?${isAdmin ? `user=${r.userId}&` : ""}date=${c.date}`} className="block rounded px-1 py-1 hover:bg-muted" title={`${formatDuration(c.minutes)} of ${formatDuration(c.capacityMin)}`}>
                        {short(c.minutes) || (c.short ? "0" : "·")}
                      </Link>
                    </td>
                  ))}
                  <td className={cn("px-3 py-2 text-right font-semibold tabular-nums", r.totalMin < r.capacityMin && "text-destructive")}>
                    {formatDuration(r.totalMin)}<span className="block text-[11px] font-normal text-muted-foreground">of {formatDuration(r.capacityMin)}</span>
                  </td>
                </tr>
              ))}
              {ts.rows.length > 1 && (
                <tr className="bg-muted/30 font-medium">
                  <td className="sticky left-0 z-10 bg-muted/30 px-3 py-2">Total</td>
                  {ts.dayTotals.map((m, i) => <td key={i} className="px-1 py-2 text-center tabular-nums">{short(m)}</td>)}
                  <td className="px-3 py-2 text-right tabular-nums">{formatDuration(ts.grandTotal)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="text-xs text-muted-foreground"><span className="mr-1 inline-block size-2.5 rounded-sm bg-destructive/20 align-middle" />Short day (worked less than capacity) · grey = weekend, leave or holiday.</p>
    </div>
  );
}
