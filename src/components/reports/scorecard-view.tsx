"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowUpDown } from "lucide-react";
import { Card } from "@/components/ui/card";
import { CsvButton } from "@/components/csv-button";
import { METRICS, Trend } from "./metrics-grid";
import type { scorecard } from "@/server/insights";

type SC = Awaited<ReturnType<typeof scorecard>>;

/** RPT-7: everyone's §5.11 metrics, sortable, with trend vs the previous period. */
export function ScorecardView({ sc, from, to }: { sc: SC; from: string; to: string }) {
  const [sort, setSort] = useState<{ i: number; dir: 1 | -1 } | null>(null);
  const rows = [...sc.rows];
  if (sort) rows.sort((a, b) => ((METRICS[sort.i].value(a.current) ?? -Infinity) - (METRICS[sort.i].value(b.current) ?? -Infinity)) * sort.dir);
  const csv = [["Person", ...METRICS.map((m) => m.label), "Sample (items done)"], ...sc.rows.map((r) => [r.name, ...METRICS.map((m) => m.value(r.current)), r.current.throughput.items])];
  return (
    <div className="space-y-3">
      <div className="flex justify-end"><CsvButton filename={`scorecard-${from}-${to}.csv`} rows={csv} /></div>
      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/40">
                <th className="sticky left-0 z-10 bg-muted/40 px-3 py-2 text-left font-medium">Person</th>
                {METRICS.map((m, i) => (
                  <th key={m.label} className="px-2 py-2 text-right font-medium" title={m.hint}>
                    <button className="inline-flex items-center gap-1 whitespace-nowrap hover:text-primary" onClick={() => setSort({ i, dir: sort?.i === i ? (-sort.dir as 1 | -1) : -1 })}>
                      {m.label}<ArrowUpDown className="size-3 opacity-50" />
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b hover:bg-muted/30">
                  <td className="sticky left-0 z-10 bg-card px-3 py-2 font-medium"><Link href={`/users/${r.id}?from=${from}&to=${to}`} className="hover:underline">{r.name}</Link></td>
                  {METRICS.map((m) => {
                    const v = m.value(r.current);
                    return (
                      <td key={m.label} className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
                        {v === null ? <span className="text-muted-foreground" title={m.empty}>—{m.empty && <span className="block text-[10px]">{m.empty}</span>}</span> : m.fmt(v)} <Trend cur={v} prev={m.value(r.previous)} def={m} />
                        {m.sample && v !== null && <span className="block text-[10px] text-muted-foreground">n={m.sample(r.current)}</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={METRICS.length + 1} className="p-6 text-center text-muted-foreground">No teammates yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
