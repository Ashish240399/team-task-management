"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { ResponsiveDialog } from "@/components/work/work-provider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { deleteSprintAction, saveSprintAction } from "@/app/actions/sprints";
import { buildSprintDates, DEFAULT_SPRINT_ALLOCATION, MAX_SPRINT_DAYS, sprintAllocation, sprintPhases, sprintSegments, type SprintAllocation, type SprintRow } from "@/lib/domain/sprints";
import { addDays, inRanges, weekday, type DateRange } from "@/lib/domain/capacity";
import { fmtDate } from "@/lib/format";

function nextSprintStart(projectStart: string, sprints: SprintRow[], calendar: { workDays: number[]; holidays: DateRange[] }) {
  const lastDeployment = sprints.flatMap((s) => s.workingDates.slice(-1)).sort().at(-1);
  let date = lastDeployment && lastDeployment >= projectStart.slice(0, 10) ? addDays(lastDeployment, 1) : projectStart.slice(0, 10);
  for (let i = 0; i < 3660; i++, date = addDays(date, 1)) {
    if (calendar.workDays.includes(weekday(date)) && !inRanges(date, calendar.holidays)) return date;
  }
  return projectStart.slice(0, 10);
}

export function SprintFormDialog({ open, onOpenChange, projectId, projectStart, deadline, calendar, initial, existingSprints = [] }: { open: boolean; onOpenChange: (open: boolean) => void; projectId: string; projectStart: string; deadline: string; calendar: { workDays: number[]; holidays: DateRange[] }; initial?: SprintRow; existingSprints?: SprintRow[] }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [startDate, setStartDate] = useState(initial?.startDate ?? nextSprintStart(projectStart, existingSprints, calendar));
  const [duration, setDuration] = useState(String(initial?.durationDays ?? initial?.workingDates.length ?? 10));
  const [teamDays, setTeamDays] = useState(() => {
    const allocation = initial ? sprintAllocation(initial.workingDates.length, initial) : DEFAULT_SPRINT_ALLOCATION;
    return { developmentDays: String(allocation.developmentDays), qaDays: String(allocation.qaDays), deploymentDays: String(allocation.deploymentDays) };
  });
  const [pending, start] = useTransition();
  const [serverError, setServerError] = useState("");
  const [rescheduleWork, setRescheduleWork] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const router = useRouter();
  let error = "";
  let phases: ReturnType<typeof sprintPhases> | undefined;
  let segments: ReturnType<typeof sprintSegments> = [];
  let allocation: SprintAllocation | undefined;
  const durationDays = duration === "" ? NaN : Number(duration);
  try {
    allocation = sprintAllocation(durationDays, durationDays === 10 ? undefined : Object.fromEntries(Object.entries(teamDays).map(([key, value]) => [key, value === "" ? NaN : Number(value)])));
    const dates = initial?.startDate === startDate && initial.workingDates.length === durationDays ? initial.workingDates : buildSprintDates(startDate, calendar.workDays, calendar.holidays, durationDays);
    phases = sprintPhases(dates, allocation);
    segments = sprintSegments(dates, allocation);
    if (startDate < projectStart.slice(0, 10) || phases.endDate > deadline.slice(0, 10)) error = "The sprint must fit between the project's start date and deadline.";
    if (!error) {
      const overlap = existingSprints.find((s) => s.id !== initial?.id && s.startDate <= phases!.endDate && (s.workingDates.at(-1) ?? s.startDate) >= startDate);
      if (overlap) error = `This sprint overlaps “${overlap.name}”. Choose dates after its end or before its start.`;
    }
  } catch (e) { error = (e as Error).message; }
  const date = (d: string) => fmtDate(d, { day: "numeric", month: "short", year: "numeric" });
  return <ResponsiveDialog panel open={open} onOpenChange={onOpenChange} title={initial ? "Edit sprint" : "Create sprint"} description="Choose a duration in working days. The 10-day default keeps 6 Development, 3 QA and 1 Deployment day.">
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (error || !name.trim() || pending || confirmDelete) return; start(async () => {
      setServerError("");
      const result = await saveSprintAction(projectId, { name, startDate, durationDays, ...allocation, rescheduleWork }, initial?.id);
      if (!result.ok) { setServerError(result.error); return; }
      toast.success(initial ? "Sprint saved" : "Sprint created");
      onOpenChange(false);
      router.refresh();
    }); }}>
      <div className="space-y-2"><Label htmlFor="sprint-name">Sprint name</Label><Input id="sprint-name" autoFocus required maxLength={100} value={name} placeholder="Sprint 1 — Accounts" onChange={(e) => setName(e.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor="sprint-start">Sprint start</Label><Input id="sprint-start" required type="date" min={projectStart.slice(0, 10)} max={deadline.slice(0, 10)} value={startDate} onChange={(e) => { setStartDate(e.target.value); setServerError(""); }} /></div>
      <div className="space-y-2"><Label htmlFor="sprint-duration">Duration (working days)</Label><Input id="sprint-duration" required type="number" min={1} max={MAX_SPRINT_DAYS} step={1} value={duration} onChange={(e) => {
        const next = e.target.value;
        if (Number(next) === 10) setTeamDays({ developmentDays: "6", qaDays: "3", deploymentDays: "1" });
        else if (durationDays === 10) setTeamDays({ developmentDays: "", qaDays: "", deploymentDays: "" });
        setDuration(next); setServerError("");
      }} /></div>
      {durationDays !== 10 && <fieldset className="space-y-3 rounded-lg border p-3"><legend className="px-1 text-sm font-medium">Team allocation</legend><p className="text-xs text-muted-foreground">Allocate all {Number.isFinite(durationDays) ? durationDays : "sprint"} working days. Enter 0 for a team that is not needed.</p><div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{([
        ["developmentDays", "Development days"], ["qaDays", "QA days"], ["deploymentDays", "Deployment / DevOps days"],
      ] as const).map(([key, label]) => <div key={key} className="space-y-2"><Label htmlFor={`sprint-${key}`}>{label}</Label><Input id={`sprint-${key}`} required type="number" min={0} max={Number.isFinite(durationDays) ? durationDays : MAX_SPRINT_DAYS} step={1} value={teamDays[key]} onChange={(e) => { setTeamDays({ ...teamDays, [key]: e.target.value }); setServerError(""); }} /></div>)}</div></fieldset>}
      {phases && !error && <dl aria-label="Sprint phase preview" className="space-y-3 rounded-lg border bg-muted/30 p-3 text-sm">{segments.map((segment) => <div key={segment.phase}><dt className="font-medium">{segment.label} · {segment.days} {segment.days === 1 ? "day" : "days"}</dt><dd className="text-muted-foreground">{date(segment.from)}{segment.to && segment.to !== segment.from ? ` – ${date(segment.to)}` : ""}</dd></div>)}</dl>}
      {initial && (initial.startDate !== startDate || initial.workingDates.length !== durationDays || Object.keys(teamDays).some(key => Number(teamDays[key as keyof SprintAllocation]) !== sprintAllocation(initial.workingDates.length, initial)[key as keyof SprintAllocation])) && <Label className="flex items-start gap-2 rounded-md border p-3 font-normal"><Checkbox checked={rescheduleWork} onCheckedChange={(checked) => setRescheduleWork(checked === true)} /><span>Shift existing development schedules to the same working-day positions in the new dates. Capacity will be checked before saving.</span></Label>}
      {(error || serverError) && <p role="alert" className="text-sm text-destructive">{serverError || error}</p>}
      <Button type="submit" className="h-11 w-full" title={error || (!name.trim() ? "Enter a sprint name" : undefined)} disabled={!name.trim() || !!error || confirmDelete} loading={pending}>{initial ? "Save sprint" : "Create sprint"}</Button>
      {initial && (confirmDelete ? <div className="space-y-3 rounded-lg border border-destructive/30 p-3">
        <p className="text-sm">Permanently delete “{initial.name}” and all its tasks and subtasks, including time logs, submissions, issues and comments? This cannot be undone.</p>
        <div className="flex gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={() => setConfirmDelete(false)}>Cancel deletion</Button>
          <Button type="button" variant="destructive" loading={pending} onClick={() => start(async () => {
            setServerError("");
            const result = await deleteSprintAction(projectId, initial.id);
            if (!result.ok) { setServerError(result.error); return; }
            toast.success("Sprint deleted");
            onOpenChange(false);
            router.refresh();
          })}>Confirm delete sprint</Button>
        </div>
      </div> : <Button type="button" variant="destructive" className="w-full" disabled={pending} onClick={() => { setServerError(""); setConfirmDelete(true); }}>Delete sprint</Button>)}
    </form>
  </ResponsiveDialog>;
}
