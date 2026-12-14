"use client";
import { useId, useState, useTransition } from "react";
import { isFinished } from "@/lib/domain/workflow";
import { toast } from "sonner";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { GripVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ResponsiveDialog, useWork } from "@/components/work/work-provider";
import { overrideStatusAction } from "@/app/actions/work";
import { formatDuration } from "@/lib/domain/time";
import { STATUS_LABEL, type Status } from "@/lib/domain/workflow";
import { hoursLabel } from "@/lib/format";
import type { ItemRow } from "@/server/queries";
import { cn } from "@/lib/utils";
import { OriginTag } from "@/components/origin-tag";
import { IssueBadge } from "@/components/work/issue-sheet";
import { SprintBadge } from "@/components/sprint-badge";

const COLUMNS: { id: string; title: string; statuses: Status[]; target: Status }[] = [
  { id: "todo", title: "To Do", statuses: ["todo"], target: "todo" },
  // BUG-51: the column says it holds paused work; dropping here pauses (In Progress needs a running timer).
  { id: "progress", title: "In Progress / Paused", statuses: ["in_progress", "paused", "qa_failed"], target: "paused" },
  { id: "partial", title: "Partial", statuses: ["partial"], target: "partial" },
  { id: "blocked", title: "Blocked", statuses: ["blocked"], target: "blocked" },
  { id: "qa", title: "QA", statuses: ["ready_for_qa", "in_qa"], target: "ready_for_qa" },
  { id: "done", title: "Ready for prod / Done", statuses: ["ready_for_prod", "done"], target: "ready_for_prod" },
];

/** PRJ-6 Board. The admin can drag a card to another column (a status override, so a reason is asked). */
export function ProjectBoard({ items, memberName, canDrag }: { items: ItemRow[]; memberName: (id: string | null) => string; canDrag: boolean }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }), useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }), useSensor(KeyboardSensor));
  const [move, setMove] = useState<{ item: ItemRow; to: Status } | null>(null);
  const [reason, setReason] = useState("Moved on the board");
  const [pending, start] = useTransition();
  // A stable id keeps dnd-kit's accessibility ids the same on the server and in the browser.
  const dndId = useId();

  const onDragEnd = (e: DragEndEvent) => {
    const item = items.find((i) => i.id === e.active.id);
    const col = COLUMNS.find((c) => c.id === e.over?.id);
    if (!item || !col || col.statuses.includes(item.status)) return;
    setMove({ item, to: col.target });
  };

  return (
    <>
      <DndContext id={dndId} sensors={sensors} onDragEnd={onDragEnd}>
        {/* BUG-24: readable columns that scroll sideways until there's room for all six. */}
        <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0 2xl:grid 2xl:grid-cols-6">
          {COLUMNS.map((col) => (
            <Column key={col.id} id={col.id} title={col.title} count={items.filter((i) => col.statuses.includes(i.status)).length}>
              {items.filter((i) => col.statuses.includes(i.status)).map((i) => <BoardCard key={i.id} i={i} memberName={memberName} canDrag={canDrag} />)}
            </Column>
          ))}
        </div>
      </DndContext>
      {canDrag && <p className="mt-2 text-xs text-muted-foreground">Drag a card to change its status (admin override, logged with a reason). Keyboard: focus a card&rsquo;s handle, press Space, move with the arrow keys, Space to drop.</p>}
      {move && (
        <ResponsiveDialog open onOpenChange={(o) => !o && setMove(null)} title={`Move to ${STATUS_LABEL[move.to]}?`} description={move.item.title}>
          {move.to === "paused" && <p className="mb-3 text-sm text-muted-foreground">Cards here are Paused until the assignee presses Resume — In Progress means a timer is running.</p>}
          <form className="space-y-3" onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await overrideStatusAction(move.item.id, move.to, reason);
              if (!r.ok) return void toast.error(r.error);
              toast.success(`Moved to ${STATUS_LABEL[move.to]}`);
              setMove(null);
            });
          }}>
            <Input className="h-10" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason" />
            <Button className="h-11 w-full" disabled={!reason.trim()} loading={pending}>Move</Button>
          </form>
        </ResponsiveDialog>
      )}
    </>
  );
}

function Column({ id, title, count, children }: { id: string; title: string; count: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} className={cn("glass min-h-40 w-72 shrink-0 snap-start space-y-2 rounded-xl p-2 ring-1 ring-(--glass-edge) transition-colors 2xl:w-auto", isOver && "bg-primary/10 ring-2 ring-primary/40")}>
      <p className="flex items-center justify-between px-1 text-sm font-semibold">{title}<span className="text-xs text-muted-foreground">{count}</span></p>
      {children}
    </div>
  );
}

function BoardCard({ i, memberName, canDrag }: { i: ItemRow; memberName: (id: string | null) => string; canDrag: boolean }) {
  const w = useWork();
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: i.id, disabled: !canDrag });
  return (
    <div
      ref={setNodeRef}
      style={transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined}
      className={cn("relative rounded-lg border bg-card shadow-xs", isDragging && "z-50 shadow-lg ring-2 ring-primary")}
    >
      <button onClick={() => w.openItem(i.id)} className="block w-full space-y-2 p-3 pr-8 text-left">
        <p className="line-clamp-4 text-sm font-medium leading-snug [overflow-wrap:anywhere]">{i.title}</p>
        <SprintBadge name={i.sprintName} />
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="truncate">{memberName(i.assigneeId)}</span>
          <span>{formatDuration(i.loggedMin)} / {hoursLabel(i.estimateHours)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <OriginTag origin={i.origin} requestedBy={i.requestedBy} />
          <IssueBadge issues={i.issues} />
          {i.status !== "todo" && !isFinished(i.status) && <span className="text-xs text-muted-foreground">{STATUS_LABEL[i.status]}</span>}
        </div>
      </button>
      {canDrag && (
        <span {...listeners} {...attributes} aria-label={`Drag ${i.title}`} className="absolute right-1 top-2 cursor-grab touch-none rounded p-1 text-muted-foreground hover:bg-muted active:cursor-grabbing">
          <GripVertical className="size-4" />
        </span>
      )}
    </div>
  );
}
