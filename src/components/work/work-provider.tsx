"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useBusy } from "@/hooks/use-busy";
import { fixSummary, issueCounts, qaSkipGate, resubmitGate } from "@/lib/domain/issues";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SidePanel } from "@/components/ui/side-panel";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SubmitForm, type SubmitPayload } from "./submit-form";
import {
  completeAction,
  markPartialAction,
  confirmTimerAction,
  getRunningTimerAction,
  getItemDetailAction,
  pauseTimerAction,
  finishTestingAction,
  raiseDependencyAction,
  startQaAction,
  startTimerAction,
} from "@/app/actions/work";
import type { ActionResult } from "@/server/action";
import { useIsMobile } from "@/hooks/use-mobile";
import { guardDiscard } from "@/lib/discard";
import type { RunningTimers } from "@/server/queries";
import { parseBranch } from "@/lib/domain/branch";
import { isReadOnly } from "@/lib/domain/permissions";
import { cheer, type Reaction } from "@/components/motion/companion-events";

type Detail = Extract<Awaited<ReturnType<typeof getItemDetailAction>>, { ok: true }>["data"];
type Dlg =
  | null
  | { type: "complete"; detail: Detail }
  | { type: "dep"; detail: Detail; me: string }
  | { type: "branch"; itemId: string }
  | { type: "finish"; itemId: string; title: string; submission: number; open: number };

type Ctx = {
  /** Any work action (or the refresh after it) is running. */
  pending: boolean;
  /** This specific action is running, e.g. isBusy(`start:${id}`). */
  isBusy: (key: string) => boolean;
  start: (itemId: string) => void;
  startQa: (itemId: string) => void;
  pause: (reason?: string, itemId?: string) => void;
  confirm: (itemId: string) => void;
  decline: (itemId: string) => void;
  partial: (itemId: string) => void;
  complete: (itemId: string) => void;
  finishTesting: (itemId: string) => void;
  logIssue: (itemId: string) => void;
  raiseDependency: (itemId: string) => void;
  openItem: (itemId: string) => void;
  running: RunningTimers;
  /** Bumps whenever a work action succeeds, so open views can reload. */
  version: number;
};

/** What each kind of work action looks like when it succeeds, by its busy key. */
const REACTIONS: [RegExp, Reaction][] = [
  [/^submit$/, { mood: "celebrate", effect: "complete" }],
  [/^(start|qa):/, { mood: "bounce", effect: "start" }],
  [/^(pause|decline):/, { mood: "wave", effect: "pause" }],
  [/^dep-submit$/, { mood: "nod", effect: "create" }],
];

const WorkCtx = createContext<Ctx | null>(null);
export const useWork = () => {
  const c = useContext(WorkCtx);
  if (!c) throw new Error("useWork must be used inside <WorkProvider>");
  return c;
};

export function WorkProvider({ children, userId, running: serverRunning }: { children: ReactNode; userId: string; running: RunningTimers }) {
  // BUG-55 / BUG-07: the timer bar stops as soon as Pause succeeds, without waiting for the page refresh.
  const [running, setRunning] = useState(serverRunning);
  const confirmationTitle = useRef<HTMLHeadingElement>(null);
  useEffect(() => setRunning(serverRunning), [serverRunning]);
  const router = useRouter();
  useEffect(() => {
    if (!running.length) return;
    let cancelled = false;
    let checking = false;
    const check = async () => {
      if (document.visibilityState === "hidden" || checking) return;
      checking = true;
      try {
        const result = await getRunningTimerAction();
        if (!cancelled && result.ok && JSON.stringify(result.data) !== JSON.stringify(running)) {
          setRunning(result.data);
          router.refresh();
        }
      } catch { /* Keep the last server state until connectivity returns. */ }
      finally { checking = false; }
    };
    const interval = setInterval(check, 45_000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [running, router]);
  const busy = useBusy();
  const [dlg, setDlg] = useState<Dlg>(null);
  const [submitDirty, setSubmitDirty] = useState(false);
  const [version, setVersion] = useState(0);
  // BUG-07: every work action revalidates on the server and its response already carries the
  // refreshed page, so the UI updates with the toast. A second router.refresh() only delayed it.
  const after = useCallback((key: string, msg?: string, reaction?: Reaction) => {
    // The hero and the screen effects react to what really happened: finishing work is worth a celebration.
    const { mood, effect } = reaction ?? REACTIONS.find(([pattern]) => pattern.test(key))?.[1] ?? { mood: "nod", effect: "success" };
    cheer(mood, effect);
    if (msg) toast.success(msg);
    setVersion((v) => v + 1);
  }, []);

  const call = useCallback(
    <T,>(key: string, fn: () => Promise<ActionResult<T>>, onOk: (data: T) => void) => {
      busy.run(key, async () => {
        const r = await fn();
        if (!r.ok) toast.error(r.error);
        else onOk(r.data);
      });
    },
    [busy],
  );

  // The developer must name their branch before dev work starts; the server asks for it (needsBranch).
  const startWith = (id: string, branch?: string) => {
    const key = `start:${id}`;
    call(key, () => startTimerAction(id, false, branch), (result) => {
      if (result?.needsBranch) setDlg({ type: "branch", itemId: id });
      else after(key, "Timer started");
    });
  };

  const loadDetail = (key: string, itemId: string, then: (d: Detail) => void) => call(key, () => getItemDetailAction(itemId), then);
  const removeRunning = (itemId: string | undefined) => setRunning((current) => current.filter((timer) => timer.itemId !== itemId));
  const pending = busy.busy;
  const isBusy = (key: string) => busy.isBusy(key);

  const ctx: Ctx = {
    pending,
    isBusy,
    version,
    running,
    partial: id => call(`partial:${id}`, () => markPartialAction(id), () => {
      removeRunning(id);
      after(`partial:${id}`, "Marked partial");
    }),
    start: (id) => startWith(id),
    startQa: (id) => call(`qa:${id}`, () => startQaAction(id), () => after(`qa:${id}`, "QA started — timer running")),
    pause: (reason, itemId = running.length === 1 ? running[0].itemId : undefined) => {
      const key = `pause:${itemId}`;
      call(key, () => pauseTimerAction(reason, itemId), () => {
        removeRunning(itemId);
        after(key, reason ? `Paused · ${reason}` : "Paused");
      });
    },
    confirm: (itemId) => call(`confirm:${itemId}`, () => confirmTimerAction(itemId), () => {
      setRunning(current => current.map(timer => timer.itemId === itemId ? { ...timer, confirmationDeadline: undefined } : timer));
      after(`confirm:${itemId}`, "Confirmed — timer still running");
    }),
    decline: (itemId) => call(`decline:${itemId}`, () => confirmTimerAction(itemId, false), () => {
      removeRunning(itemId);
      after(`decline:${itemId}`, "Timer paused at 10 PM — later time excluded");
    }),
    // BUG-13: say up front when open issues block a resubmission, before the form is filled in.
    complete: (id) =>
      loadDetail(`complete:${id}`, id, (detail) => {
        const gate = resubmitGate(detail.issues.map((i) => i.status));
        if (!gate.ok) return void toast.error(gate.error);
        setDlg({ type: "complete", detail });
      }),
    // BUG-10: failing a submission is a big step — confirm when open issues will send it back.
    finishTesting: (id) =>
      loadDetail(`finish:${id}`, id, (detail) => {
        const open = issueCounts(detail.issues.map((i) => i.status)).unresolved;
        if (open) setDlg({ type: "finish", itemId: id, title: detail.item.title, submission: detail.item.submissionCount, open });
        else finishNow(id);
      }),
    // Issues live on the task's Issues tab.
    // BUG-11: open the item's Issues tab with the new-issue form ready.
    logIssue: (id) => router.push(`/items/${id}?tab=issues&new=issue`),
    raiseDependency: (id) => loadDetail(`dep:${id}`, id, (detail) => setDlg({ type: "dep", detail, me: userId })),
    // Items open on their own page (they used to open in a side drawer).
    openItem: (id) => router.push(`/items/${id}`),
  };

  const close = () => { setDlg(null); setSubmitDirty(false); };
  function finishNow(id: string) {
    call(`finish:${id}`, () => finishTestingAction(id), (r) => after(`finish:${id}`, r.clean ? "Ready for prod ✅" : "Sent back to the developer with the issues", r.clean ? { mood: "celebrate", effect: "complete" } : { mood: "nod", effect: "success" }));
  }

  const confirmationTimer = running.find(timer => timer.confirmationDeadline);

  return (
    <WorkCtx.Provider value={ctx}>
      {children}

      <Dialog open={!!confirmationTimer}>
        {confirmationTimer && (
          <DialogContent key={confirmationTimer.itemId} showCloseButton={false} onOpenAutoFocus={event => { event.preventDefault(); confirmationTitle.current?.focus(); }} onEscapeKeyDown={event => event.preventDefault()} onInteractOutside={event => event.preventDefault()}>
            <DialogHeader>
              <DialogTitle ref={confirmationTitle} tabIndex={-1}>Are you still working on {confirmationTimer.title || "this task"}?</DialogTitle>
              <DialogDescription>
                Confirm to keep tracking your work. If you are no longer working, we&apos;ll pause the timer at 10 PM and exclude later time. No response within one hour of the reminder also pauses it at 10 PM.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" disabled={pending} loading={isBusy(`decline:${confirmationTimer.itemId}`)} onClick={() => ctx.decline(confirmationTimer.itemId)}>No, pause at 10 PM</Button>
              <Button disabled={pending} loading={isBusy(`confirm:${confirmationTimer.itemId}`)} onClick={() => ctx.confirm(confirmationTimer.itemId)}>Yes, keep working</Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {dlg?.type === "complete" && (
        <ResponsiveDialog panel open onOpenChange={guardDiscard(submitDirty, close)} title={`Mark complete · Submission #${dlg.detail.item.submissionCount + 1}`} description={dlg.detail.item.title}>
          <SubmitForm
            submissionNumber={dlg.detail.item.submissionCount + 1}
            qaRequiredDefault={dlg.detail.item.qaRequired}
            qaLocked={!qaSkipGate(dlg.detail.item, dlg.detail.issues.map((i) => i.status)).ok}
            lastFailReason={dlg.detail.submissions[0]?.qa.result === "fail" ? dlg.detail.submissions[0].qa.reason : null}
            fixPrefill={fixSummary(dlg.detail.issues.map((i) => ({ number: i.number, title: i.title, status: i.status, lastFixComment: [...i.events].reverse().find((e) => e.status === "fixed")?.comment ?? undefined })))}
            pending={pending}
            onDirtyChange={setSubmitDirty}
            loggedMin={dlg.detail.item.loggedMin}
            needsBranch={!dlg.detail.item.branch}
            usedCommitIds={dlg.detail.submissions.flatMap((s) => s.commits.map((c) => c.commitId))}
            onSubmit={(p: SubmitPayload) =>
              call("submit", () => completeAction(dlg.detail.item.id, p), (r) => {
                removeRunning(dlg.detail.item.id);
                close();
                if (r?.noQaTester) toast.warning("No QA tester is on this project yet — the admin has been told.");
                after("submit", p.qaReady ? "Submitted — sent to QA" : "Submitted — marked Done");
              })
            }
          />
        </ResponsiveDialog>
      )}


      {dlg?.type === "dep" && (
        <DependencyDialog
          detail={dlg.detail}
          me={dlg.me}
          pending={pending}
          onClose={close}
          onSubmit={(input) => call("dep-submit", () => raiseDependencyAction(dlg.detail.item.id, input), () => { close(); after("dep-submit", input.keepWorking ? "Dependency raised" : "Dependency raised — item is Blocked"); })}
        />
      )}

      {dlg?.type === "finish" && (
        <Dialog open onOpenChange={close}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Send submission #{dlg.submission} back to the developer?</DialogTitle>
              <DialogDescription>
                “{dlg.title}” has {dlg.open} open issue{dlg.open === 1 ? "" : "s"}. Sending it back fails this submission and gives the developer the full list.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={close}>Keep testing</Button>
              <Button variant="destructive" onClick={() => { const id = dlg.itemId; close(); finishNow(id); }}>Send back to developer</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {dlg?.type === "branch" && (
        <BranchDialog
          pending={pending}
          onClose={close}
          onSubmit={(branch) => { const id = dlg.itemId; close(); startWith(id, branch); }}
        />
      )}

    </WorkCtx.Provider>
  );
}

/**
 * Bottom sheet on phones, centred dialog on desktop — for short questions and confirmations.
 * Forms pass `panel` instead: a full-height side panel with room for every field.
 */
export function ResponsiveDialog({ open, onOpenChange, title, description, panel, children }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; panel?: boolean; children: ReactNode }) {
  const mobile = useIsMobile();
  if (panel) return <SidePanel open={open} onOpenChange={onOpenChange} title={title} description={description}>{children}</SidePanel>;
  if (mobile) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="bottom" className="max-h-[92dvh] overflow-y-auto rounded-t-2xl">
          <SheetHeader className="text-left">
            <SheetTitle>{title}</SheetTitle>
            {description && <SheetDescription>{description}</SheetDescription>}
          </SheetHeader>
          <div className="px-4 pb-6">{children}</div>
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

function DependencyDialog({ detail, me, pending, onClose, onSubmit }: { detail: Detail; me: string; pending: boolean; onClose: () => void; onSubmit: (i: { providerId?: string; externalProviderName?: string; description: string; neededBy?: string; keepWorking: boolean }) => void }) {
  const [providerId, setProvider] = useState("");
  const [externalName, setExternalName] = useState("");
  const external = providerId === "external";
  const [description, setDescription] = useState("");
  const [neededBy, setNeededBy] = useState("");
  const [keepWorking, setKeep] = useState(false);
  const people = detail.members.filter((m) => m.id !== me && !isReadOnly(m));
  return (
    <ResponsiveDialog panel open onOpenChange={onClose} title="Raise a dependency" description={`You need something to continue “${detail.item.title}”.`}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSubmit({ ...(external ? { externalProviderName: externalName.trim() } : { providerId }), description, neededBy, keepWorking }); }}>
        <div className="space-y-2">
          <Label htmlFor="dependency-provider">Who do you need it from?</Label>
          <Select value={providerId} onValueChange={setProvider}>
            <SelectTrigger id="dependency-provider" className="h-10 w-full"><SelectValue placeholder="Choose a teammate or external contact" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="external">Someone outside the project</SelectItem>
              {people.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          {external && <div className="space-y-2"><Label htmlFor="external-contact">Person or team name</Label><Input id="external-contact" required maxLength={120} value={externalName} onChange={e => setExternalName(e.target.value)} placeholder="e.g. Priya from DevOps" /></div>}
          <Label htmlFor="need">What do you need?</Label>
          <Textarea id="need" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. The /orders API response format" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="by">Needed by (optional)</Label>
          <Input id="by" type="date" className="h-10" value={neededBy} onChange={(e) => setNeededBy(e.target.value)} />
        </div>
        <Label className="flex items-start gap-2 rounded-lg border p-3 font-normal">
          <Checkbox checked={keepWorking} onCheckedChange={(v) => setKeep(v === true)} className="mt-0.5" />
          <span>
            Keep working in parallel
            <span className="block text-xs text-muted-foreground">Otherwise the item becomes Blocked and your timer pauses.</span>
          </span>
        </Label>
        <Button type="submit" size="lg" className="h-11 w-full" disabled={!providerId || (external && !externalName.trim()) || !description.trim()} loading={pending}>Raise dependency</Button>
      </form>
    </ResponsiveDialog>
  );
}

/** Asked when a developer starts a task that has no branch yet. */
export function BranchDialog({ pending, onClose, onSubmit, initial = "", title = "Which branch are you working on?", cta = "Start work" }: { pending: boolean; onClose: () => void; onSubmit: (branch: string) => void; initial?: string; title?: string; cta?: string }) {
  const [branch, setBranch] = useState(initial);
  const check = parseBranch(branch);
  const showError = branch.trim() !== "" && !check.ok;
  return (
    <ResponsiveDialog open onOpenChange={(o) => !o && onClose()} title={title} description="Required so every change can be traced. Paste the branch name or a link to it.">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (check.ok) onSubmit(check.value); }}>
        <div className="space-y-2">
          <Label htmlFor="branch">Branch name</Label>
          <Input id="branch" autoFocus className="h-10 font-mono text-sm" value={branch} onChange={(e) => setBranch(e.target.value)} placeholder="e.g. feature/login-page" aria-invalid={showError} autoComplete="off" spellCheck={false} />
          {showError && !check.ok && <p className="text-xs text-destructive">{check.error}</p>}
        </div>
        <Button type="submit" size="lg" className="h-11 w-full" disabled={!check.ok || (check.ok && check.value === initial)} loading={pending}>{cta}</Button>
      </form>
    </ResponsiveDialog>
  );
}
