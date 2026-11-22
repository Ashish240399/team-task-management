import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import type { Metrics } from "@/lib/domain/metrics";
import { cn } from "@/lib/utils";
import { hoursLabel } from "@/lib/format";

/** empty: why a ratio has no value (BUG-37). */
type Def = { label: string; hint: string; value: (m: Metrics) => number | null; fmt: (n: number) => string; sample?: (m: Metrics) => number; higherIsBetter?: boolean; neutral?: boolean; empty?: string };

export const METRICS: Def[] = [
  { label: "Estimate accuracy", hint: "Σ estimate ÷ Σ actual dev hours. 1.0 = perfect.", value: (m) => m.estimateAccuracy.value, fmt: (n) => n.toFixed(2), sample: (m) => m.estimateAccuracy.sample, neutral: true, empty: "no finished items" },
  { label: "Within estimate", hint: "Completed items within estimate (+ tolerance).", value: (m) => m.withinEstimateRate.value, fmt: (n) => `${n}%`, sample: (m) => m.withinEstimateRate.sample, higherIsBetter: true, empty: "no finished items" },
  { label: "QA first-pass", hint: "QA’d items that passed on submission #1.", value: (m) => m.qaFirstPassRate.value, fmt: (n) => `${n}%`, sample: (m) => m.qaFirstPassRate.sample, higherIsBetter: true, empty: "nothing QA'd" },
  { label: "Submissions to pass", hint: "Average QA rounds before passing.", value: (m) => m.avgSubmissionsToPass.value, fmt: (n) => n.toFixed(1), sample: (m) => m.avgSubmissionsToPass.sample, higherIsBetter: false, empty: "nothing passed QA" },
  { label: "Rework hours", hint: "Hours logged after QA fails.", value: (m) => m.reworkHours, fmt: (n) => hoursLabel(n), higherIsBetter: false },
  { label: "Blocked hours", hint: "Waiting on dependencies — not counted against anyone.", value: (m) => m.blockedHours, fmt: (n) => hoursLabel(n), neutral: true },
  { label: "Responsiveness", hint: "Median hours to acknowledge / deliver requests.", value: (m) => m.responsiveness.ackHours, fmt: (n) => hoursLabel(n), sample: (m) => m.responsiveness.sample, higherIsBetter: false, empty: "no requests" },
  { label: "Utilization", hint: "Worked hours ÷ capacity.", value: (m) => m.utilization, fmt: (n) => `${n}%`, neutral: true },
  { label: "Throughput", hint: "Items and estimated hours completed.", value: (m) => m.throughput.items, fmt: (n) => `${n} items`, higherIsBetter: true },
];

export function Trend({ cur, prev, def }: { cur: number | null; prev: number | null; def: Def }) {
  if (cur === null || prev === null || cur === prev) return null;
  const up = cur > prev;
  const good = def.neutral ? null : def.higherIsBetter ? up : !up;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return <Icon aria-label={up ? "up vs previous period" : "down vs previous period"} className={cn("inline size-3.5", good === null ? "text-muted-foreground" : good ? "text-success" : "text-destructive")} />;
}

/** §5.11 — every metric shows its sample size. */
export function MetricsGrid({ m, prev }: { m: Metrics; prev?: Metrics }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
      {METRICS.map((d) => {
        const v = d.value(m);
        return (
          <Card key={d.label} className="gap-1 p-4" title={d.hint}>
            <p className="text-xs text-muted-foreground">{d.label}</p>
            <p className="text-xl font-semibold tabular-nums">
              {v === null ? <span className="text-muted-foreground" title={d.empty}>—{d.empty && <span className="block text-xs font-normal">{d.empty}</span>}</span> : d.fmt(v)} {prev && <Trend cur={v} prev={d.value(prev)} def={d} />}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {d.label === "Responsiveness" && m.responsiveness.deliverHours !== null ? `deliver ${m.responsiveness.deliverHours} h · ` : ""}
              {d.label === "Throughput" ? `${m.throughput.hours} h estimated` : d.sample ? `based on ${d.sample(m)} item${d.sample(m) === 1 ? "" : "s"}` : d.hint}
            </p>
          </Card>
        );
      })}
    </div>
  );
}
