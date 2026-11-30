"use client";
import { authenticatedFetch } from "@/lib/api-client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Download, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Section } from "./section";
import { LeaveList } from "@/components/reports/profile-view";
import { PushToggle } from "@/components/shell/push-toggle";
import { updateSettingsAction } from "@/app/actions/admin";
import type { settingsPage } from "@/server/insights";
import { cn } from "@/lib/utils";

type D = Awaited<ReturnType<typeof settingsPage>>;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const FIELDS = [
  { key: "autoPauseHours", label: "Timer auto-pause after (hours)", hint: "A timer running longer is paused at the cutoff and flagged for review.", step: 0.5, min: 1, max: 24, unit: "hours" },
  { key: "deadlineBufferDays", label: "Deadline buffer (working days)", hint: "Finishing inside the buffer shows the project as At risk.", step: 1, min: 0, max: 30, unit: "days" },
  { key: "overEstimateRemainderPct", label: "Over-estimate remainder (%)", hint: "Assumed work left when an item is over its estimate but not done.", step: 5, min: 0, max: 200, unit: "%" },
  { key: "withinEstimateTolerancePct", label: "Within-estimate tolerance (%)", hint: "Used by the within-estimate rate metric.", step: 5, min: 0, max: 100, unit: "%" },
  { key: "defaultHoursPerDay", label: "Default hours per day", hint: "For new teammates. Each person can be changed on their profile.", step: 0.5, min: 1, max: 16, unit: "hours" },
] as const;

/** BUG-62: the export takes a while — show "Preparing…" until the file is ready. */
function ExportButton() {
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const res = await authenticatedFetch("/api/export");
      if (!res.ok) throw new Error(String(res.status));
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "teamtrack-backup.json";
      const url = URL.createObjectURL(await res.blob());
      const a = Object.assign(document.createElement("a"), { href: url, download: name });
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Backup downloaded");
    } catch {
      toast.error("Couldn't prepare the export. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant="outline" className="w-fit" loading={busy} onClick={go}>
      <Download />{busy ? "Preparing export…" : "Export all data (JSON)"}
    </Button>
  );
}

export function SettingsView({ d, readOnly = false }: { d: D; readOnly?: boolean }) {
  const [pending, start] = useTransition();
  const [f, setF] = useState({ ...d.settings });
  // BUG-18: range errors show on the field, before saving.
  const errorOf = (x: (typeof FIELDS)[number]) => {
    const raw = String(f[x.key] ?? "").trim();
    const n = Number(raw);
    if (raw === "" || !Number.isFinite(n) || n < x.min || n > x.max) return `Enter ${x.min}–${x.max}${x.unit === "%" ? "%" : ` ${x.unit}`}`;
    return null;
  };
  const invalid = FIELDS.some((x) => errorOf(x));
  const save = () =>
    start(async () => {
      const r = await updateSettingsAction({
        autoPauseHours: Number(f.autoPauseHours),
        deadlineBufferDays: Number(f.deadlineBufferDays),
        overEstimateRemainderPct: Number(f.overEstimateRemainderPct),
        withinEstimateTolerancePct: Number(f.withinEstimateTolerancePct),
        defaultHoursPerDay: Number(f.defaultHoursPerDay),
        defaultWorkDays: f.defaultWorkDays,
      });
      if (!r.ok) return void toast.error(r.error);
      toast.success("Settings saved");
    });

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <Section title="Defaults">
        <Card className="gap-4 p-4">
          <p className="text-sm">Timezone: <b>{d.settings.timezone}</b> <span className="text-muted-foreground">— reports use its midnight as the day boundary.</span></p>
          {FIELDS.map((x) => (
            <div key={x.key} className="space-y-1">
              <Label htmlFor={x.key}>{x.label}</Label>
              <Input disabled={readOnly} id={x.key} type="number" step={x.step} min={x.min} max={x.max} className="h-10 w-32" aria-invalid={!!errorOf(x)} aria-describedby={`${x.key}-err`} value={f[x.key]} onChange={(e) => setF({ ...f, [x.key]: e.target.value as unknown as number })} />
              {errorOf(x) && <p id={`${x.key}-err`} className="text-xs text-destructive">{errorOf(x)}</p>}
              <p className="text-xs text-muted-foreground">{x.hint}</p>
            </div>
          ))}
          <div className="space-y-1">
            <Label>Default working days</Label>
            <div className="flex flex-wrap gap-1">
              {[1, 2, 3, 4, 5, 6, 0].map((day) => {
                const on = (f.defaultWorkDays as number[]).includes(day);
                return (
                  <button disabled={readOnly} key={day} type="button" aria-pressed={on} onClick={() => setF({ ...f, defaultWorkDays: on ? f.defaultWorkDays.filter((x: number) => x !== day) : [...f.defaultWorkDays, day] })}
                    className={cn("h-9 w-11 rounded-md border text-sm font-medium", on ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:border-primary")}>{DAYS[day]}</button>
                );
              })}
            </div>
          </div>
          {!readOnly && <Button className="w-fit" disabled={invalid} loading={pending} onClick={save}><Save />Save settings</Button>}
        </Card>
      </Section>

      <div className="space-y-8">
        <Section title="Holidays">
          <Card className="p-4"><LeaveList userId={null} leaves={d.holidays} editable={!readOnly} title="Company holidays (no one works)" /></Card>
        </Section>
        <Section title="Team leave">
          <Card className="space-y-2 p-4">
            <LeaveList userId={null} leaves={d.leaves} editable={false} title="Upcoming and past leave" />
            <p className="text-xs text-muted-foreground">Add leave from each person’s profile: {d.people.map((p, i) => <span key={p.id}>{i > 0 && ", "}<Link href={`/users/${p.id}`} className="text-primary hover:underline">{p.name}</Link></span>)}</p>
          </Card>
        </Section>
        <Section title="Backup & notifications">
          <Card className="gap-3 p-4">
            <p className="text-sm text-muted-foreground">Download everything (projects, items, time, submissions, dependencies, comments, audit log) as one JSON file. Passwords are not included.</p>
            {!readOnly && <ExportButton />}
            {!readOnly && <PushToggle />}
          </Card>
        </Section>
      </div>
    </div>
  );
}
