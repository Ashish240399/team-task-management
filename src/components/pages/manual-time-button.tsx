"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TimeEntryDialog } from "@/components/work/time-entry-dialog";

export function ManualTimeButton({ items }: { items: { id: string; title: string; projectCode?: string }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} disabled={!items.length}><Plus />Add time manually</Button>
      {open && <TimeEntryDialog mode={{ kind: "manual", items }} onClose={() => setOpen(false)} />}
    </>
  );
}
