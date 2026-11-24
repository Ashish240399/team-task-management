"use client";
import { useId } from "react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { developmentRangeError, shiftDevelopmentRange, sprintPhases, type DevelopmentRange, type SprintRow } from "@/lib/domain/sprints";
import { fmtDate } from "@/lib/format";

export type ScheduleValue = { sprintId: string; plannedStartDate: string; plannedFinishDate: string };

function phasesFor(dates: readonly string[]) {
  try { return sprintPhases(dates); } catch { return null; }
}

export function developmentDatesError(dates: readonly string[], range: DevelopmentRange): string | null {
  if (!phasesFor(dates)) return "This sprint has invalid or missing working dates. Edit the sprint before scheduling work.";
  return developmentRangeError(dates, range);
}

export function scheduleRangeError(sprints: SprintRow[], value: ScheduleValue): string | null {
  const sprint = sprints.find((s) => s.id === value.sprintId);
  if (!sprint) return "Choose a sprint before setting development dates.";
  return developmentDatesError(sprint.workingDates, value);
}

export function initialSchedule(sprints: SprintRow[], initial?: DevelopmentRange & { sprintId?: string | null }): ScheduleValue {
  const sprint = sprints.find((s) => s.id === initial?.sprintId) ?? sprints[0];
  return { sprintId: initial?.sprintId ?? sprint?.id ?? "", plannedStartDate: initial?.plannedStartDate ?? sprint?.workingDates[0] ?? "", plannedFinishDate: initial?.plannedFinishDate ?? sprint?.workingDates[5] ?? "" };
}

/** Restrict both ends to the six snapshotted development days, including shared holidays. */
export function DevelopmentDateFields({ workingDates = [], value, onChange, labelSuffix = "" }: { workingDates?: readonly string[]; value: DevelopmentRange; onChange: (value: { plannedStartDate: string; plannedFinishDate: string }) => void; labelSuffix?: string }) {
  const id = useId();
  const phases = phasesFor(workingDates);
  const days = phases ? workingDates.slice(0, 6) : [];
  const start = days.includes(value.plannedStartDate ?? "") ? value.plannedStartDate! : "";
  const finishDays = start ? days.filter((date) => date >= start) : [];
  const finish = finishDays.includes(value.plannedFinishDate ?? "") ? value.plannedFinishDate! : "";
  const error = developmentDatesError(workingDates, value);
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
  const phases = phasesFor(sprint?.workingDates ?? []);
  return <fieldset className="space-y-3 rounded-lg border bg-muted/20 p-3">
    <div className="space-y-2">
      <Label htmlFor={`${id}-sprint`}>Sprint</Label>
      <Select value={sprint?.id ?? ""} disabled={inherited || !sprints.length} onValueChange={(sprintId) => {
        const next = sprints.find((s) => s.id === sprintId);
        let range = { plannedStartDate: "", plannedFinishDate: "" };
        if (sprint && next) {
          try { range = shiftDevelopmentRange(sprint.workingDates, next.workingDates, value); } catch { /* Invalid legacy schedules need an explicit new range. */ }
        }
        onChange({ sprintId, ...range });
      }}>
        <SelectTrigger id={`${id}-sprint`} aria-label="Sprint" className="h-10 w-full"><SelectValue placeholder={sprints.length ? "Choose a sprint" : "Create a sprint before adding tasks"} /></SelectTrigger>
        <SelectContent>{sprints.map((s) => <SelectItem key={s.id} value={s.id}>{s.name} · {fmtDate(s.startDate, { day: "numeric", month: "short" })}</SelectItem>)}</SelectContent>
      </Select>
      {inherited && <p className="text-xs text-muted-foreground">Inherited from the parent task.</p>}
    </div>
    {rollup ? <p className="text-xs text-muted-foreground">Development dates roll up from approved subtasks. When moving to another sprint, confirm shifting their dates below.</p> : <DevelopmentDateFields workingDates={sprint?.workingDates} value={value} onChange={(range) => onChange({ ...value, ...range })} />}
    {rollup && !phases && <p role="alert" className="text-xs text-destructive">This sprint has invalid or missing working dates. Edit the sprint before scheduling work.</p>}
    {phases && <p className="text-xs text-muted-foreground">Dev ends {fmtDate(phases.devEnd, { day: "numeric", month: "short" })}. QA + bug fixes: {fmtDate(phases.qaStart, { day: "numeric", month: "short" })} – {fmtDate(phases.qaEnd, { day: "numeric", month: "short" })}. Deployment: {fmtDate(phases.deployDate, { day: "numeric", month: "short" })}.</p>}
  </fieldset>;
}
