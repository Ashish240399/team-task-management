"use client";
import { useState } from "react";
import { useBusy } from "@/hooks/use-busy";
import { toast } from "sonner";
import { ArrowRight, Check, Clock, ShieldAlert, Sparkles, X, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Section, Empty } from "./section";
import { useWork } from "@/components/work/work-provider";
import { TimeEntryDialog } from "@/components/work/time-entry-dialog";
import { decideCorrectionAction, decideManualEntryAction, markReviewedAction } from "@/app/actions/time";
import { approveProposalAction } from "@/app/actions/items";
import { formatDuration } from "@/lib/domain/time";
import { fmtDateTime, fmtTime } from "@/lib/format";
import { DevelopmentDateFields, developmentDatesError } from "@/components/projects/sprint-fields";
import type { approvals } from "@/server/insights";

type D = Awaited<ReturnType<typeof approvals>>;

export function ApprovalsView({ d }: { d: D }) {
  const w = useWork();
  const { run, isBusy, busy } = useBusy();
  const [hours, setHours] = useState<Record<string, string>>({});
  const [ranges, setRanges] = useState<Record<string, { plannedStartDate: string; plannedFinishDate: string }>>({});
  const rangeFor = (p: D["proposed"][number]) => ranges[p.id] ?? { plannedStartDate: p.workingDates?.[0] ?? "", plannedFinishDate: p.workingDates?.[5] ?? "" };
  const [edit, setEdit] = useState<{ logId: string; startedAt: string; endedAt: string } | null>(null);
  // BUG-46: rejecting asks for a reason that is sent to the person.
  const [rejecting, setRejecting] = useState<{ key: string; what: string; go: (reason: string) => Promise<{ ok: boolean; error?: string }> } | null>(null);
  const [reason, setReason] = useState("");
  const askReject = (key: string, what: string, go: (reason: string) => Promise<{ ok: boolean; error?: string }>) => { setReason(""); setRejecting({ key, what, go }); };
  const total = d.manual.length + d.corrections.length + d.proposed.length + d.review.length;

  const act = (key: string, fn: () => Promise<{ ok: boolean; error?: string }>, msg: string) =>
    run(key, async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error);
      toast.success(msg);
    });
  const b = (key: string) => ({ loading: isBusy(key), disabled: busy && !isBusy(key) });

  if (!total) return <Empty icon={<Check className="size-8" />} title="Nothing waiting for you" hint="New requests show up here and in your notifications." />;

  return (
    <div className="space-y-8">
      {d.manual.length > 0 && (
        <Section title="Manual time entries" count={d.manual.length}>
          <Card className="gap-0 divide-y p-0">
            {d.manual.map((m) => (
              <Row key={m.id} icon={<Clock className="text-primary" />}
                title={<><b>{m.user}</b> · {formatDuration(m.durationMin)} on <button className="hover:underline" onClick={() => w.openItem(m.itemId)}>{m.item}</button></>}
                meta={`${fmtDateTime(m.startedAt)} – ${fmtTime(m.endedAt)} · “${m.reason}”`}>
                <Button size="sm" {...b(`m-ok:${m.id}`)} onClick={() => act(`m-ok:${m.id}`, () => decideManualEntryAction(m.id, true), "Approved")}><Check />Approve</Button>
                <Button size="sm" variant="ghost" {...b(`m-no:${m.id}`)} onClick={() => askReject(`m-no:${m.id}`, `${m.user}'s manual entry`, (why) => decideManualEntryAction(m.id, false, why))}><X />Reject</Button>
              </Row>
            ))}
          </Card>
        </Section>
      )}

      {d.corrections.length > 0 && (
        <Section title="Time corrections" count={d.corrections.length}>
          <Card className="gap-0 divide-y p-0">
            {d.corrections.map((c) => (
              <Row key={c.id} icon={<Pencil className="text-primary" />}
                title={<><b>{c.user}</b> · <button className="hover:underline" onClick={() => w.openItem(c.itemId)}>{c.item}</button></>}
                meta={<span className="flex flex-wrap items-center gap-1"><span className="line-through">{c.originalStart ? `${fmtDateTime(c.originalStart)}–${fmtTime(c.originalEnd!)}` : "—"}</span><ArrowRight className="size-3" /><b>{fmtDateTime(c.requestedStart)}–{fmtTime(c.requestedEnd)}</b>{c.originalStart && c.originalEnd && <b className="tabular-nums">({correctionDelta(c.originalStart, c.originalEnd, c.requestedStart, c.requestedEnd)})</b>}<span>· “{c.reason}”</span></span>}>
                <Button size="sm" {...b(`c-ok:${c.id}`)} onClick={() => act(`c-ok:${c.id}`, () => decideCorrectionAction(c.id, true), "Correction applied")}><Check />Approve</Button>
                <Button size="sm" variant="ghost" {...b(`c-no:${c.id}`)} onClick={() => askReject(`c-no:${c.id}`, `${c.user}'s time correction`, (why) => decideCorrectionAction(c.id, false, why))}><X />Reject</Button>
              </Row>
            ))}
          </Card>
        </Section>
      )}

      {d.proposed.length > 0 && (
        <Section title="Proposed subtasks" count={d.proposed.length}>
          <Card className="gap-0 divide-y p-0">
            {d.proposed.map((p) => (
              <Row key={p.id} icon={<Sparkles className="text-primary" />}
                title={<><button className="font-medium hover:underline" onClick={() => w.openItem(p.id)}>{p.title}</button> <span className="text-muted-foreground">by {p.user}</span></>}
                meta={`Under “${p.parent}”${p.sprintName ? ` · ${p.sprintName}` : ""}${p.description ? ` · ${p.description}` : ""}`}>
                <Label className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground">Estimate
                  <Input type="number" step={0.25} min={0.25} placeholder="hours" aria-label={`Estimate for ${p.title}`} className="h-8 w-20" value={hours[p.id] ?? ""} onChange={(e) => setHours({ ...hours, [p.id]: e.target.value })} />h
                </Label>
                <DevelopmentDateFields workingDates={p.workingDates} value={rangeFor(p)} labelSuffix={` for ${p.title}`} onChange={(range) => setRanges({ ...ranges, [p.id]: range })} />
                <Button size="sm" title={!hours[p.id] ? "Set an estimate first" : developmentDatesError(p.workingDates ?? [], rangeFor(p)) ?? undefined} loading={isBusy(`p-ok:${p.id}`)} disabled={!hours[p.id] || !!developmentDatesError(p.workingDates ?? [], rangeFor(p)) || (busy && !isBusy(`p-ok:${p.id}`))} onClick={() => act(`p-ok:${p.id}`, () => approveProposalAction(p.id, Number(hours[p.id]), true, undefined, rangeFor(p)), "Approved")}><Check />Approve</Button>
                <Button size="sm" variant="ghost" {...b(`p-no:${p.id}`)} onClick={() => askReject(`p-no:${p.id}`, `the subtask “${p.title}”`, (why) => approveProposalAction(p.id, 0, false, why))}><X />Reject</Button>
              </Row>
            ))}
          </Card>
        </Section>
      )}

      {d.review.length > 0 && (
        <Section title="Auto-paused timers to review" count={d.review.length}>
          <Card className="gap-0 divide-y p-0">
            {d.review.map((l) => (
              <Row key={l.id} icon={<ShieldAlert className="text-warning-foreground dark:text-warning" />}
                title={<><b>{l.user}</b> · <button className="hover:underline" onClick={() => w.openItem(l.itemId)}>{l.item}</button></>}
                meta={`${fmtDateTime(l.startedAt)}${l.endedAt ? `–${fmtTime(l.endedAt)}` : ""} · ${formatDuration(l.durationMin)} — ran past the cutoff`}>
                <Button size="sm" variant="outline" onClick={() => l.endedAt && setEdit({ logId: l.id, startedAt: l.startedAt, endedAt: l.endedAt })}><Pencil />Fix time</Button>
                <Button size="sm" variant="ghost" {...b(`r:${l.id}`)} onClick={() => act(`r:${l.id}`, () => markReviewedAction(l.id), "Marked as reviewed")}><Check />It’s fine</Button>
              </Row>
            ))}
          </Card>
        </Section>
      )}
      {edit && <TimeEntryDialog mode={{ kind: "edit", ...edit }} onClose={() => setEdit(null)} />}

      <Dialog open={!!rejecting} onOpenChange={(o) => !o && setRejecting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject {rejecting?.what}?</DialogTitle>
            <DialogDescription>They&rsquo;ll get a notification with your reason.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="reject-reason">Reason <span className="text-destructive">*</span></Label>
            <Textarea id="reject-reason" autoFocus rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. The meeting was already logged on the timer" />
            {!reason.trim() && <p className="text-xs text-muted-foreground">Required — say why so they can fix it.</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejecting(null)}>Cancel</Button>
            <Button
              variant="destructive"
              disabled={!reason.trim()}
              loading={!!rejecting && isBusy(rejecting.key)}
              onClick={() => {
                const r = rejecting!;
                run(r.key, async () => {
                  const res = await r.go(reason.trim());
                  if (!res.ok) return void toast.error(res.error);
                  toast.success("Rejected — they've been told why");
                  setRejecting(null);
                });
              }}
            >
              Reject
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** BUG-67: how much a correction changes the entry, e.g. "+60 m". */
export function correctionDelta(origStart: string, origEnd: string, newStart: string, newEnd: string) {
  const min = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 60000);
  const d = min(newStart, newEnd) - min(origStart, origEnd);
  return `${d > 0 ? "+" : d < 0 ? "−" : "±"}${formatDuration(Math.abs(d))}`;
}

function Row({ icon, title, meta, children }: { icon: React.ReactNode; title: React.ReactNode; meta: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3">
      <span className="[&>svg]:size-4.5">{icon}</span>
      <div className="min-w-0 flex-1 text-sm">
        <p className="truncate">{title}</p>
        <div className="text-xs text-muted-foreground">{meta}</div>
      </div>
      <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">{children}</div>
    </div>
  );
}
