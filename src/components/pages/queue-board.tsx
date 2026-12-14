"use client";
import { useEffect, useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/badges";
import { useWork } from "@/components/work/work-provider";
import { reorderQueueAction } from "@/app/actions/planning";
import { fmtDate, hoursLabel } from "@/lib/format";
import type { personQueues } from "@/server/insights";
import type { Status } from "@/lib/domain/workflow";
import { cn } from "@/lib/utils";

type Q = Awaited<ReturnType<typeof personQueues>>[number];
type QItem = Q["items"][number];
const PRIORITY = ["critical", "high", "medium", "low"] as const;

/** §5.10.8: drag to reorder a person's queue (within a priority, which always comes first). */
export function QueueBoard({ queues, readOnly = false }: { queues: Q[]; readOnly?: boolean }) {
  if (!queues.length) return <p className="text-sm text-muted-foreground">No teammates yet.</p>;
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {queues.map((q) => <PersonQueue key={q.id} q={q} readOnly={readOnly} />)}
    </div>
  );
}

function PersonQueue({ q, readOnly }: { q: Q; readOnly: boolean }) {
  const total = q.items.reduce((s, i) => s + (i.remainingHours ?? 0), 0);
  const last = q.items.map((i) => i.finish).filter(Boolean).sort().at(-1);
  return (
    <Card className="gap-3 p-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-semibold">{q.name}</p>
        <p className="text-xs text-muted-foreground">{hoursLabel(total)} left{last ? ` · free ${fmtDate(last, { day: "numeric", month: "short" })}` : ""}</p>
      </div>
      {PRIORITY.map((p) => {
        const items = q.items.filter((i) => i.priority === p);
        return items.length ? <PriorityGroup key={p} priority={p} items={items} readOnly={readOnly} /> : null;
      })}
      {!q.items.length && <p className="text-sm text-muted-foreground">Nothing assigned.</p>}
    </Card>
  );
}

function PriorityGroup({ priority, items: initial, readOnly }: { priority: string; items: QItem[]; readOnly: boolean }) {
  const [items, setItems] = useState(initial);
  const [pending, start] = useTransition();
  useEffect(() => setItems(initial), [initial]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  const onDragEnd = (e: DragEndEvent) => {
    if (readOnly || !e.over || e.active.id === e.over.id) return;
    const next = arrayMove(items, items.findIndex((i) => i.id === e.active.id), items.findIndex((i) => i.id === e.over!.id));
    setItems(next);
    start(async () => {
      const r = await reorderQueueAction(next.map((i) => i.id));
      if (!r.ok) {
        toast.error(r.error);
        setItems(initial);
      } else {
        toast.success("Queue updated — timeline recalculated");
      }
    });
  };

  // dnd-kit numbers its accessibility ids from a counter, which differs between the server and the
  // browser when a page has several boards; React's id is the same on both.
  const dndId = useId();
  return (
    <div className={cn("space-y-1", pending && "opacity-70")}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{priority}</p>
      <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
          <ul className="space-y-1">{items.map((i) => <QueueRow key={i.id} i={i} readOnly={readOnly} />)}</ul>
        </SortableContext>
      </DndContext>
    </div>
  );
}

function QueueRow({ i, readOnly }: { i: QItem; readOnly: boolean }) {
  const w = useWork();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: i.id, disabled: readOnly });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("flex items-center gap-2 rounded-lg border bg-card px-2 py-2", isDragging && "z-10 shadow-lg ring-2 ring-primary")}>
      {!readOnly && <span {...listeners} {...attributes} aria-label={`Reorder ${i.title}`} className="cursor-grab touch-none rounded p-1 text-muted-foreground hover:bg-muted active:cursor-grabbing"><GripVertical className="size-4" /></span>}
      <button className="min-w-0 flex-1 text-left" onClick={() => w.openItem(i.id)}>
        <span className="block truncate text-sm font-medium"><span className="text-xs text-muted-foreground">{i.projectCode}</span> {i.title}</span>
        <span className={cn("block text-xs text-muted-foreground", i.overEstimate && "text-destructive")}>
          {hoursLabel(i.remainingHours ?? 0)} left · {i.start ? `${fmtDate(i.start, { day: "numeric", month: "short" })} → ${fmtDate(i.finish!, { day: "numeric", month: "short" })}` : "not scheduled"}
        </span>
      </button>
      <StatusBadge status={i.status as Status} className="hidden sm:inline-flex" />
    </li>
  );
}
