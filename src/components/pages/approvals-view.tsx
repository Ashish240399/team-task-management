"use client";
import { useState } from "react";
import { useBusy } from "@/hooks/use-busy";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowRight, Check, Clock, ShieldAlert, Sparkles, X, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Section, Empty } from "./section";
import { useWork } from "@/components/work/work-provider";
import { TimeEntryDialog } from "@/components/work/time-entry-dialog";
import { decideCorrectionAction, decideManualEntryAction, markReviewedAction } from "@/app/actions/time";
import { approveProposalAction } from "@/app/actions/items";
import { formatDuration } from "@/lib/domain/time";
import { fmtDateTime, fmtTime } from "@/lib/format";
import type { approvals } from "@/server/insights";

type D = Awaited<ReturnType<typeof approvals>>;

export function ApprovalsView({ d }: { d: D }) {
  const router = useRouter();
  const w = useWork();
  const { run, isBusy, busy } = useBusy();
  const [hours, setHours] = useState<Record<string, string>>({});
  const [edit, setEdit] = useState<{ logId: string; startedAt: string; endedAt: string } | null>(null);
  const total = d.manual.length + d.corrections.length + d.proposed.length + d.review.length;

  const act = (key: string, fn: () => Promise<{ ok: boolean; error?: string }>, msg: string) =>
    run(key, async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error);
      toast.success(msg);
      router.refresh();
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
                <Button size="sm" variant="ghost" {...b(`m-no:${m.id}`)} onClick={() => act(`m-no:${m.id}`, () => decideManualEntryAction(m.id, false), "Rejected")}><X />Reject</Button>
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
                meta={<span className="flex flex-wrap items-center gap-1"><span className="line-through">{c.originalStart ? `${fmtDateTime(c.originalStart)}–${fmtTime(c.originalEnd!)}` : "—"}</span><ArrowRight className="size-3" /><b>{fmtDateTime(c.requestedStart)}–{fmtTime(c.requestedEnd)}</b><span>· “{c.reason}”</span></span>}>
                <Button size="sm" {...b(`c-ok:${c.id}`)} onClick={() => act(`c-ok:${c.id}`, () => decideCorrectionAction(c.id, true), "Correction applied")}><Check />Approve</Button>
                <Button size="sm" variant="ghost" {...b(`c-no:${c.id}`)} onClick={() => act(`c-no:${c.id}`, () => decideCorrectionAction(c.id, false), "Rejected")}><X />Reject</Button>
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
                meta={`Under “${p.parent}”${p.description ? ` · ${p.description}` : ""}`}>
                <Input type="number" step={0.25} min={0.25} placeholder="h" aria-label={`Estimate for ${p.title}`} className="h-8 w-20" value={hours[p.id] ?? ""} onChange={(e) => setHours({ ...hours, [p.id]: e.target.value })} />
                <Button size="sm" loading={isBusy(`p-ok:${p.id}`)} disabled={!hours[p.id] || (busy && !isBusy(`p-ok:${p.id}`))} onClick={() => act(`p-ok:${p.id}`, () => approveProposalAction(p.id, Number(hours[p.id]), true), "Approved")}><Check />Approve</Button>
                <Button size="sm" variant="ghost" {...b(`p-no:${p.id}`)} onClick={() => act(`p-no:${p.id}`, () => approveProposalAction(p.id, 0, false), "Rejected")}><X />Reject</Button>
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
    </div>
  );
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
