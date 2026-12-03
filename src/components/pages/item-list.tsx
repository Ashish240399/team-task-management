"use client";
import { ItemCard } from "@/components/work/item-card";
import type { ItemRow } from "@/server/queries";

/** Grid of item cards; the viewer can work on items assigned to them. */
export function ItemList({ items, me, mode = "work", readOnly = false }: { readOnly?: boolean; items: (ItemRow & { reason?: string; canTest?: boolean; testerName?: string })[]; me: string; mode?: "work" | "qa" | "testing" | "history" }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {items.map((i) => (
        <ItemCard
          key={i.id}
          item={i}
          can={{ work: !readOnly && mode === "work" && i.assigneeId === me, qa: !readOnly && mode === "qa" && !!i.canTest, recordQa: !readOnly && mode === "testing" && !!i.canTest }}
          summary={mode === "history"}
          extra={<>
            {i.testerName && <p className="text-xs text-muted-foreground">Testing by {i.testerName}</p>}
            {mode === "qa" && !readOnly && i.canTest === false && <p className="text-xs text-muted-foreground">You submitted this task. Another tester can pick it up.</p>}
            {i.reason && <p className="rounded-md bg-destructive/5 p-2 text-xs"><span className="font-medium text-destructive">Failed:</span> {i.reason}</p>}
          </>}
        />
      ))}
    </div>
  );
}
