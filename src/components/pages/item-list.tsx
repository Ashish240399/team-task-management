"use client";
import { ItemCard } from "@/components/work/item-card";
import type { ItemRow } from "@/server/queries";

/** Grid of item cards; the viewer can work on items assigned to them. */
export function ItemList({ items, me, mode = "work" }: { items: (ItemRow & { reason?: string })[]; me: string; mode?: "work" | "qa" | "testing" | "history" }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {items.map((i) => (
        <ItemCard
          key={i.id}
          item={i}
          can={{ work: mode === "work" && i.assigneeId === me, qa: mode === "qa", recordQa: mode === "testing" }}
          summary={mode === "history"}
          extra={i.reason ? <p className="rounded-md bg-destructive/5 p-2 text-xs"><span className="font-medium text-destructive">{mode === "history" ? "You failed it:" : "Failed:"}</span> {i.reason}</p> : undefined}
        />
      ))}
    </div>
  );
}
