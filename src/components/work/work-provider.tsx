"use client";
import { createContext, useCallback, useContext, useEffect, useState, useTransition, type ReactNode } from "react";
import { useBusy } from "@/hooks/use-busy";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SubmitForm, type SubmitPayload } from "./submit-form";
import {
  completeAction,
  getItemDetailAction,
  pauseTimerAction,
  qaResultAction,
  raiseDependencyAction,
  startQaAction,
  startTimerAction,
} from "@/app/actions/work";
import type { ActionResult } from "@/server/action";
import { useIsMobile } from "@/hooks/use-mobile";
import type { RunningTimer } from "@/server/queries";

type Detail = Extract<Awaited<ReturnType<typeof getItemDetailAction>>, { ok: true }>["data"];
type Dlg =
  | null
  | { type: "complete"; detail: Detail }
  | { type: "fail"; itemId: string; title: string }
  | { type: "dep"; detail: Detail; me: string }
  | { type: "switch"; currentTitle: string; retry: () => void };

type Ctx = {
  /** Any work action (or the refresh after it) is running. */
  pending: boolean;
  /** This specific action is running, e.g. isBusy(`start:${id}`). */
  isBusy: (key: string) => boolean;
  start: (itemId: string) => void;
  startQa: (itemId: string) => void;
  pause: (reason?: string) => void;
  complete: (itemId: string) => void;
  pass: (itemId: string) => void;
  fail: (itemId: string, title: string) => void;
  raiseDependency: (itemId: string) => void;
  openItem: (itemId: string) => void;
  running: RunningTimer;
  /** Bumps whenever a work action succeeds, so open views can reload. */
  version: number;
};

const WorkCtx = createContext<Ctx | null>(null);
export const useWork = () => {
  const c = useContext(WorkCtx);
  if (!c) throw new Error("useWork must be used inside <WorkProvider>");
  return c;
};

export function WorkProvider({ children, userId, running }: { children: ReactNode; userId: string; running: RunningTimer }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const busy = useBusy();
  const [refreshing, startRefresh] = useTransition();
  const [settleKey, setSettleKey] = useState<string | null>(null);
  const [dlg, setDlg] = useState<Dlg>(null);
  const [version, setVersion] = useState(0);
  // Keep the clicked button spinning until the refreshed page data has arrived.
  useEffect(() => {
    if (!refreshing) setSettleKey(null);
  }, [refreshing]);

  const after = useCallback(
    (key: string, msg?: string) => {
      if (msg) toast.success(msg);
      setVersion((v) => v + 1);
      setSettleKey(key);
      startRefresh(() => router.refresh());
    },
    [router],
  );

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

  const withSwitch = useCallback(
    (key: string, action: (confirm: boolean) => Promise<ActionResult<{ needsConfirm: boolean; currentTitle?: string } | undefined>>, msg: string) => {
      const go = (confirm: boolean) =>
        call(key, () => action(confirm), (d) => {
          if (d?.needsConfirm) setDlg({ type: "switch", currentTitle: d.currentTitle ?? "another item", retry: () => go(true) });
          else after(key, msg);
        });
      go(false);
    },
    [call, after],
  );

  const loadDetail = (key: string, itemId: string, then: (d: Detail) => void) => call(key, () => getItemDetailAction(itemId), then);
  const pending = busy.busy || refreshing;
  const isBusy = (key: string) => busy.isBusy(key) || settleKey === key;

  const ctx: Ctx = {
    pending,
    isBusy,
    version,
    running,
    start: (id) => withSwitch(`start:${id}`, (c) => startTimerAction(id, c), "Timer started"),
    startQa: (id) => withSwitch(`qa:${id}`, (c) => startQaAction(id, c), "QA started — timer running"),
    pause: (reason) => call("pause", () => pauseTimerAction(reason), () => after("pause", reason ? `Paused · ${reason}` : "Paused")),
    complete: (id) => loadDetail(`complete:${id}`, id, (detail) => setDlg({ type: "complete", detail })),
    pass: (id) => call(`pass:${id}`, () => qaResultAction(id, "pass"), () => after(`pass:${id}`, "Passed ✅ — marked Done")),
    fail: (itemId, title) => setDlg({ type: "fail", itemId, title }),
    raiseDependency: (id) => loadDetail(`dep:${id}`, id, (detail) => setDlg({ type: "dep", detail, me: userId })),
    // Shallow URL update: the drawer opens instantly without re-rendering the page on the server.
    openItem: (id) => {
      const sp = new URLSearchParams(params.toString());
      sp.set("item", id);
      window.history.pushState(null, "", `${pathname}?${sp}`);
    },
  };

  const close = () => setDlg(null);

  return (
    <WorkCtx.Provider value={ctx}>
      {children}

      {dlg?.type === "complete" && (
        <ResponsiveDialog open onOpenChange={close} title={`Mark complete · Submission #${dlg.detail.item.submissionCount + 1}`} description={dlg.detail.item.title}>
          <SubmitForm
            submissionNumber={dlg.detail.item.submissionCount + 1}
            qaRequiredDefault={dlg.detail.item.qaRequired}
            lastFailReason={dlg.detail.submissions[0]?.qa.result === "fail" ? dlg.detail.submissions[0].qa.reason : null}
            pending={pending}
            onSubmit={(p: SubmitPayload) =>
              call("submit", () => completeAction(dlg.detail.item.id, p), () => {
                close();
                after("submit", p.qaReady ? "Submitted — sent to QA" : "Submitted — marked Done");
              })
            }
          />
        </ResponsiveDialog>
      )}

      {dlg?.type === "fail" && <FailDialog title={dlg.title} pending={pending} onClose={close} onSubmit={(reason) => call("fail", () => qaResultAction(dlg.itemId, "fail", reason), () => { close(); after("fail", "Failed — sent back to the developer"); })} />}

      {dlg?.type === "dep" && (
        <DependencyDialog
          detail={dlg.detail}
          me={dlg.me}
          pending={pending}
          onClose={close}
          onSubmit={(input) => call("dep-submit", () => raiseDependencyAction(dlg.detail.item.id, input), () => { close(); after("dep-submit", input.keepWorking ? "Dependency raised" : "Dependency raised — item is Blocked"); })}
        />
      )}

      {dlg?.type === "switch" && (
        <Dialog open onOpenChange={close}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Switch your timer?</DialogTitle>
              <DialogDescription>Your timer is running on “{dlg.currentTitle}”. Only one timer can run at a time — it will be paused (Switching task).</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={close}>Keep current</Button>
              <Button onClick={() => { close(); dlg.retry(); }}>Pause it & switch</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </WorkCtx.Provider>
  );
}

/** Bottom sheet on phones, centred dialog on desktop. */
export function ResponsiveDialog({ open, onOpenChange, title, description, children }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children: ReactNode }) {
  const mobile = useIsMobile();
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

function FailDialog({ title, pending, onClose, onSubmit }: { title: string; pending: boolean; onClose: () => void; onSubmit: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  return (
    <ResponsiveDialog open onOpenChange={onClose} title="Fail QA" description={title}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (reason.trim()) onSubmit(reason.trim()); }}>
        <div className="space-y-2">
          <Label htmlFor="reason">What failed?</Label>
          <Textarea id="reason" autoFocus rows={4} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Steps, what you expected, what happened" />
          <p className="text-xs text-muted-foreground">It goes back to the same developer automatically.</p>
        </div>
        <Button type="submit" variant="destructive" size="lg" className="h-11 w-full" disabled={!reason.trim()} loading={pending}>
          Fail & send back
        </Button>
      </form>
    </ResponsiveDialog>
  );
}

function DependencyDialog({ detail, me, pending, onClose, onSubmit }: { detail: Detail; me: string; pending: boolean; onClose: () => void; onSubmit: (i: { providerId: string; description: string; neededBy?: string; keepWorking: boolean }) => void }) {
  const [providerId, setProvider] = useState("");
  const [description, setDescription] = useState("");
  const [neededBy, setNeededBy] = useState("");
  const [keepWorking, setKeep] = useState(false);
  const people = detail.members.filter((m) => m.id !== me);
  return (
    <ResponsiveDialog open onOpenChange={onClose} title="Raise a dependency" description={`You need something to continue “${detail.item.title}”.`}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSubmit({ providerId, description, neededBy, keepWorking }); }}>
        <div className="space-y-2">
          <Label>Who do you need it from?</Label>
          <Select value={providerId} onValueChange={setProvider}>
            <SelectTrigger className="h-10 w-full"><SelectValue placeholder="Pick a teammate" /></SelectTrigger>
            <SelectContent>
              {people.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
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
        <Button type="submit" size="lg" className="h-11 w-full" disabled={!providerId || !description.trim()} loading={pending}>Raise dependency</Button>
      </form>
    </ResponsiveDialog>
  );
}
