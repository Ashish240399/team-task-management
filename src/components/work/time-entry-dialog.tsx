"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ResponsiveDialog } from "./work-provider";
import { addManualEntryAction, adminEditLogAction, requestCorrectionAction } from "@/app/actions/time";

const istParts = (iso: string) => {
  const d = new Date(iso);
  const date = d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const time = d.toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false });
  return { date, time };
};

type Mode =
  | { kind: "manual"; items: { id: string; title: string; projectCode?: string }[]; itemId?: string }
  | { kind: "correct"; logId: string; startedAt: string; endedAt: string }
  | { kind: "edit"; logId: string; startedAt: string; endedAt: string };

/** TMR-9 manual entry · TMR-8 correction request · admin direct edit. */
export function TimeEntryDialog({ mode, onClose, onDone }: { mode: Mode; onClose: () => void; onDone?: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const s = mode.kind === "manual" ? { date: today, time: "09:00" } : istParts(mode.startedAt);
  const e = mode.kind === "manual" ? { date: today, time: "10:00" } : istParts(mode.endedAt);
  const [itemId, setItemId] = useState(mode.kind === "manual" ? mode.itemId ?? "" : "");
  const [date, setDate] = useState(s.date);
  const [from, setFrom] = useState(s.time);
  const [to, setTo] = useState(e.time);
  const [reason, setReason] = useState("");

  const title = { manual: "Add time manually", correct: "Request a correction", edit: "Edit time entry" }[mode.kind];
  const desc = {
    manual: "For when you forgot the timer. It counts once the admin approves it.",
    correct: "You can't edit time yourself — the admin will review this. The original stays on record.",
    edit: "Admin edit. The change is written to the audit log.",
  }[mode.kind];

  const submit = () =>
    start(async () => {
      const r =
        mode.kind === "manual"
          ? await addManualEntryAction({ itemId, date, start: from, end: to, reason })
          : mode.kind === "correct"
            ? await requestCorrectionAction(mode.logId, { date, start: from, end: to, reason })
            : await adminEditLogAction(mode.logId, { date, start: from, end: to, reason });
      if (!r.ok) return void toast.error(r.error);
      toast.success({ manual: "Sent for approval", correct: "Correction requested", edit: "Time updated" }[mode.kind]);
      onClose();
      onDone?.();
      router.refresh();
    });

  return (
    <ResponsiveDialog open onOpenChange={(o) => !o && onClose()} title={title} description={desc}>
      <form className="space-y-4" onSubmit={(ev) => { ev.preventDefault(); submit(); }}>
        {mode.kind === "manual" && (
          <div className="space-y-2">
            <Label>Item</Label>
            <Select value={itemId} onValueChange={setItemId}>
              <SelectTrigger className="h-10 w-full"><SelectValue placeholder="Pick one of your items" /></SelectTrigger>
              <SelectContent>{mode.items.map((i) => <SelectItem key={i.id} value={i.id}>{i.projectCode ? `${i.projectCode} · ` : ""}{i.title}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        )}
        <div className="grid grid-cols-3 gap-2">
          <div className="col-span-3 space-y-2 sm:col-span-1"><Label htmlFor="te-date">Date</Label><Input id="te-date" type="date" max={today} className="h-10" value={date} onChange={(ev) => setDate(ev.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="te-from">Start</Label><Input id="te-from" type="time" className="h-10" value={from} onChange={(ev) => setFrom(ev.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="te-to">End</Label><Input id="te-to" type="time" className="h-10" value={to} onChange={(ev) => setTo(ev.target.value)} /></div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="te-reason">Reason</Label>
          <Textarea id="te-reason" rows={2} value={reason} onChange={(ev) => setReason(ev.target.value)} placeholder={mode.kind === "manual" ? "e.g. Forgot to start the timer after standup" : "e.g. Forgot to pause for lunch at 13:00"} />
        </div>
        <p className="text-xs text-muted-foreground">Times are in IST.</p>
        <Button size="lg" className="h-11 w-full" disabled={!reason.trim() || (mode.kind === "manual" && !itemId)} loading={pending}>
          {mode.kind === "manual" ? "Send for approval" : mode.kind === "correct" ? "Request correction" : "Save"}
        </Button>
      </form>
    </ResponsiveDialog>
  );
}
