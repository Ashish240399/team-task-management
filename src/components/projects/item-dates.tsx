"use client";
import { useState, useTransition } from "react";
import { CalendarClock } from "lucide-react";
import { toast } from "sonner";
import { updateItemDatesAction } from "@/app/actions/items";
import { Button } from "@/components/ui/button";
import { ResponsiveDialog } from "@/components/work/work-provider";
import type { DevelopmentRange, SprintRow } from "@/lib/domain/sprints";
import { DevelopmentDateFields, developmentDatesError, initialSchedule } from "./sprint-fields";

export function ItemDatesButton({ item, sprint, onDone, requiresApproval }: {
  item: DevelopmentRange & { id: string; sprintId?: string | null };
  sprint: SprintRow;
  onDone: () => Promise<void>;
  requiresApproval: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [dates, setDates] = useState(() => initialSchedule([sprint], item));
  const [pending, start] = useTransition();
  const error = developmentDatesError(sprint.workingDates, dates, sprint);
  const save = () => start(async () => {
    if (error || pending) return;
    const result = await updateItemDatesAction(item.id, { plannedStartDate: dates.plannedStartDate, plannedFinishDate: dates.plannedFinishDate });
    if (!result.ok) return void toast.error(result.error);
    toast.success(result.data.pendingApproval ? "Date change sent for admin approval" : "Development dates updated");
    setOpen(false);
    await onDone();
  });
  return <>
    <Button variant="outline" size="sm" onClick={() => { setDates(initialSchedule([sprint], item)); setOpen(true); }}><CalendarClock />{requiresApproval ? "Request date change" : "Change dates"}</Button>
    <ResponsiveDialog open={open} onOpenChange={value => { if (!pending) setOpen(value); }} title={requiresApproval ? "Request development date change" : "Change development dates"} description={`Choose working days within the Development phase of ${sprint.name}.${requiresApproval ? " An admin must approve your request before the schedule changes." : ""}`}>
      <form className="space-y-4" onSubmit={event => { event.preventDefault(); save(); }}>
        <fieldset disabled={pending}>
          <DevelopmentDateFields workingDates={sprint.workingDates} allocation={sprint} value={dates} onChange={range => setDates({ ...dates, ...range })} />
        </fieldset>
        <Button type="submit" disabled={!!error} loading={pending}>{requiresApproval ? "Submit request" : "Save dates"}</Button>
      </form>
    </ResponsiveDialog>
  </>;
}
