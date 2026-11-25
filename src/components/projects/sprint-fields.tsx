"use client";
import { useId } from "react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { developmentRangeError, shiftDevelopmentRange, sprintAllocation, sprintPhases, sprintSegments, type DevelopmentRange, type SprintAllocation, type SprintRow } from "@/lib/domain/sprints";
import { fmtDate } from "@/lib/format";

export type ScheduleValue = { sprintId: string; plannedStartDate: string; plannedFinishDate: string };

function phasesFor(dates: readonly string[], allocation?: Partial<SprintAllocation>) {
  try { return sprintPhases(dates, allocation); } catch { return null; }
}

export function developmentDatesError(dates: readonly string[], range: DevelopmentRange, allocation?: Partial<SprintAllocation>): string | null {
  const phases = phasesFor(dates, allocation);
  if (!phases) return "This sprint has invalid or missing working dates. Edit the sprint before scheduling work.";
  if (!phases.devStart) return "This sprint has no Development days. Choose a sprint with a Development allocation to schedule work.";
  return developmentRangeError(dates, range, allocation);
}

export function scheduleRangeError(sprints: SprintRow[], value: ScheduleValue): string | null {
  const sprint = sprints.find((s) => s.id === value.sprintId);
  if (!sprint) return "Choose a sprint before setting development dates.";
  return developmentDatesError(sprint.workingDates, value, sprint);
}

export function initialSchedule(sprints: SprintRow[], initial?: DevelopmentRange & { sprintId?: string | null }): ScheduleValue {
  const sprint = sprints.find((s) => s.id === initial?.sprintId) ?? sprints[0];
  const phases = sprint ? phasesFor(sprint.workingDates, sprint) : null;
  return { sprintId: initial?.sprintId ?? sprint?.id ?? "", plannedStartDate: initial?.plannedStartDate ?? phases?.devStart ?? "", plannedFinishDate: initial?.plannedFinishDate ?? phases?.devEnd ?? "" };
}

/** Restrict both ends to the sprint's allocated, snapshotted development days. */
export function DevelopmentDateFields({ workingDates = [], allocation, value, onChange, labelSuffix = "" }: { workingDates?: readonly string[]; allocation?: Partial<SprintAllocation>; value: DevelopmentRange; onChange: (value: { plannedStartDate: string; plannedFinishDate: string }) => void; labelSuffix?: string }) {
  const id = useId();
  const phases = phasesFor(workingDates, allocation);
  const days = phases ? workingDates.slice(0, sprintAllocation(workingDates.length, allocation).developmentDays) : [];
  const start = days.includes(value.plannedStartDate ?? "") ? value.plannedStartDate! : "";
  const finishDays = start ? days.filter((date) => date >= start) : [];
  const finish = finishDays.includes(value.plannedFinishDate ?? "") ? value.plannedFinishDate! : "";
  const error = developmentDatesError(workingDates, value, allocation);
  const date = (d: string) => fmtDate(d, { day: "numeric", month: "short", year: "numeric" });
  return <div className="space-y-2">
    <div className="grid grid-cols-2 gap-3">
      <div className="space-y-2"><Label htmlFor={`${id}-start`}>Development start</Label>
        <Select value={start} disabled={!days.length} onValueChange={(plannedStartDate) => onChange({ plannedStartDate, plannedFinishDate: finish && finish >= plannedStartDate ? finish : plannedStartDate })}>
          <SelectTrigger id={`${id}-start`} aria-label={`Development start${labelSuffix}`} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined} className="h-10 w-full"><SelectValue placeholder="Choose a working day" /></SelectTrigger>
          <SelectContent>{days.map((d) => <SelectItem key={d} value={d}>{date(d)}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="space-y-2"><Label htmlFor={`${id}-finish`}>Development finish</Label>
        <Select value={finish} disabled={!finishDays.length} onValueChange={(plannedFinishDate) => onChange({ plannedStartDate: start, plannedFinishDate })}>
          <SelectTrigger id={`${id}-finish`} aria-label={`Development finish${labelSuffix}`} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined} className="h-10 w-full"><SelectValue placeholder="Choose a working day" /></SelectTrigger>
          <SelectContent>{finishDays.map((d) => <SelectItem key={d} value={d}>{date(d)}</SelectItem>)}</SelectContent>
        </Select>
      </div>
    </div>
    {error && <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{error}</p>}
  </div>;
}

export function SprintFields({ sprints, value, onChange, inherited = false, rollup = false }: { sprints: SprintRow[]; value: ScheduleValue; onChange: (value: ScheduleValue) => void; inherited?: boolean; rollup?: boolean }) {
  const id = useId();
  const sprint = sprints.find((s) => s.id === value.sprintId);
  const phases = phasesFor(sprint?.workingDates ?? [], sprint);
  return <fieldset className="space-y-3 rounded-lg border bg-muted/20 p-3">
    <div className="space-y-2">
      <Label htmlFor={`${id}-sprint`}>Sprint</Label>
      <Select value={sprint?.id ?? ""} disabled={inherited || !sprints.length} onValueChange={(sprintId) => {
        const next = sprints.find((s) => s.id === sprintId);
        let range = { plannedStartDate: "", plannedFinishDate: "" };
        if (sprint && next) {
          try { range = shiftDevelopmentRange(sprint.workingDates, next.workingDates, value, sprint, next); } catch { /* An incompatible development window needs an explicit new range. */ }
        }
        onChange({ sprintId, ...range });
      }}>
        <SelectTrigger id={`${id}-sprint`} aria-label="Sprint" className="h-10 w-full"><SelectValue placeholder={sprints.length ? "Choose a sprint" : "Create a sprint before adding tasks"} /></SelectTrigger>
        <SelectContent>{sprints.map((s) => <SelectItem key={s.id} value={s.id}>{s.name} · {fmtDate(s.startDate, { day: "numeric", month: "short" })}</SelectItem>)}</SelectContent>
      </Select>
      {inherited && <p className="text-xs text-muted-foreground">Inherited from the parent task.</p>}
    </div>
    {rollup ? <p className="text-xs text-muted-foreground">Development dates roll up from approved subtasks. When moving to another sprint, confirm shifting their dates below.</p> : <DevelopmentDateFields workingDates={sprint?.workingDates} allocation={sprint} value={value} onChange={(range) => onChange({ ...value, ...range })} />}
    {rollup && !phases && <p role="alert" className="text-xs text-destructive">This sprint has invalid or missing working dates. Edit the sprint before scheduling work.</p>}
    {phases && <p className="text-xs text-muted-foreground">{sprintSegments(sprint!.workingDates, sprint).map(segment => `${segment.label}: ${fmtDate(segment.from, { day: "numeric", month: "short" })}${segment.to && segment.to !== segment.from ? ` – ${fmtDate(segment.to, { day: "numeric", month: "short" })}` : ""}.`).join(" ")}</p>}
  </fieldset>;
}
