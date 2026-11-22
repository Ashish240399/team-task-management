"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TimeEntryDialog } from "@/components/work/time-entry-dialog";

export function ManualTimeButton({ items }: { items: { id: string; title: string; projectCode?: string }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <span className="inline-flex flex-col items-end gap-0.5">
        <Button variant="outline" onClick={() => setOpen(true)} disabled={!items.length} aria-describedby={!items.length ? "manual-none" : undefined}><Plus />Add time manually</Button>
        {/* BUG-66: say why it's disabled */}
        {!items.length && <span id="manual-none" className="text-xs text-muted-foreground">No items assigned to you yet</span>}
      </span>
      {open && <TimeEntryDialog mode={{ kind: "manual", items }} onClose={() => setOpen(false)} />}
    </>
  );
}
