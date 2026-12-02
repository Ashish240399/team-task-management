"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { authenticatedFetch } from "@/lib/api-client";
import type { FailureDetail, FailureList, FailureStatus, FailureSummary } from "@/lib/api-failures";
import { fmtDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Empty } from "@/components/pages/section";
import { cn } from "@/lib/utils";

const ALL = "all";
const duration = (ms: number) => `${ms.toLocaleString("en-IN")} ms`;
const statusTone = (code: number) => (code >= 500 ? "destructive" : "outline");

type ListState = { phase: "loading" | "ready" | "error"; items: FailureSummary[]; environments: string[]; nextCursor: string | null; loadingMore: boolean; moreFailed?: boolean };
type DetailState = { phase: "loading" } | { phase: "ready"; failure: FailureDetail; completing: boolean; completeError: string | null } | { phase: "error"; message: string };
const GONE = "This failure is no longer available.";
class Blocked extends Error {}

/** The project's API Failures tab: reported 4xx/5xx requests, newest first, with details on demand. */
export function ProjectApiFailures({ projectId, canDelete = false }: { projectId: string; canDelete?: boolean }) {
  const [status, setStatus] = useState<FailureStatus>("open");
  const [environment, setEnvironment] = useState(ALL);
  const [list, setList] = useState<ListState>({ phase: "loading", items: [], environments: [], nextCursor: null, loadingMore: false });
  const [selected, setSelected] = useState<FailureSummary | null>(null);
  const [detail, setDetail] = useState<DetailState | null>(null);
  const [removal, setRemoval] = useState<{ phase: "idle" | "confirm" | "deleting"; error: string | null }>({ phase: "idle", error: null });
  // Responses for a superseded filter, page or selection are dropped.
  const listRequest = useRef(0);
  const detailRequest = useRef(0);

  const listUrl = useCallback((cursor: string | null) => {
    const query = new URLSearchParams({ status });
    if (environment !== ALL) query.set("environment", environment);
    if (cursor) query.set("cursor", cursor);
    return `/api/projects/${projectId}/api-failures?${query.toString()}`;
  }, [projectId, status, environment]);

  const load = useCallback(async (cursor: string | null) => {
    const request = ++listRequest.current;
    setList((current) => cursor ? { ...current, loadingMore: true, moreFailed: false } : { phase: "loading", items: [], environments: current.environments, nextCursor: null, loadingMore: false });
    try {
      const response = await authenticatedFetch(listUrl(cursor), { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const page = (await response.json()) as FailureList;
      if (request !== listRequest.current) return;
      setList((current) => ({ phase: "ready", items: cursor ? [...current.items, ...page.items] : page.items, environments: page.environments, nextCursor: page.nextCursor, loadingMore: false }));
    } catch {
      if (request !== listRequest.current) return;
      setList((current) => cursor ? { ...current, loadingMore: false, moreFailed: true } : { ...current, phase: "error", loadingMore: false });
    }
  }, [listUrl]);

  useEffect(() => { void load(null); }, [load]);
  // Refreshes triggered after an await must use the filters current at that moment, not when they started.
  const latestLoad = useRef(load);
  useEffect(() => { latestLoad.current = load; }, [load]);
  const refreshList = () => void latestLoad.current(null);
  const latestStatus = useRef(status);
  useEffect(() => { latestStatus.current = status; }, [status]);

  const open = async (failure: FailureSummary) => {
    const request = ++detailRequest.current;
    setRemoval({ phase: "idle", error: null });
    setSelected(failure);
    setDetail({ phase: "loading" });
    try {
      const response = await authenticatedFetch(`/api/projects/${projectId}/api-failures/${failure.id}`, { cache: "no-store" });
      if (request !== detailRequest.current) return;
      if (!response.ok) {
        setDetail({ phase: "error", message: response.status === 404 ? GONE : "Could not load this failure." });
        if (response.status === 404) refreshList(); // the row is stale
        return;
      }
      const body = (await response.json()) as FailureDetail;
      if (request === detailRequest.current) setDetail({ phase: "ready", failure: body, completing: false, completeError: null });
    } catch {
      if (request === detailRequest.current) setDetail({ phase: "error", message: "Could not load this failure." });
    }
  };
  const markCompleted = async (failure: FailureDetail) => {
    const request = detailRequest.current;
    const current = () => request === detailRequest.current;
    setDetail({ phase: "ready", failure, completing: true, completeError: null });
    try {
      const response = await authenticatedFetch(`/api/projects/${projectId}/api-failures/${failure.id}`, { method: "PATCH", cache: "no-store" });
      if (response.status === 404) {
        if (current()) setDetail({ phase: "error", message: GONE });
        refreshList();
        return;
      }
      if (response.status === 403) throw new Blocked();
      if (!response.ok) throw new Error(String(response.status));
      const done = (await response.json()) as { completedAt: string; expiresAt: string };
      if (current()) setDetail({ phase: "ready", failure: { ...failure, ...done }, completing: false, completeError: null });
      // Keep loaded pages: drop the row locally; reload only if the Completed view is showing now.
      setList((list) => ({ ...list, items: list.items.filter((item) => item.id !== failure.id) }));
      if (latestStatus.current === "completed") refreshList();
    } catch (error) {
      const message = error instanceof Blocked ? "TeamTrack blocked this request. Reload the page and try again." : "Could not mark this failure completed. Try again.";
      if (current()) setDetail({ phase: "ready", failure, completing: false, completeError: message });
    }
  };
  const remove = async (failure: FailureDetail) => {
    const request = detailRequest.current;
    const current = () => request === detailRequest.current;
    setRemoval({ phase: "deleting", error: null });
    try {
      const response = await authenticatedFetch(`/api/projects/${projectId}/api-failures/${failure.id}`, { method: "DELETE", cache: "no-store" });
      if (response.status === 404) {
        if (current()) { setRemoval({ phase: "idle", error: null }); setDetail({ phase: "error", message: GONE }); }
        refreshList();
        return;
      }
      if (response.status === 403) throw new Blocked();
      if (!response.ok) throw new Error(String(response.status));
      setList((list) => ({ ...list, items: list.items.filter((item) => item.id !== failure.id) }));
      if (current()) close();
    } catch (error) {
      const message = error instanceof Blocked ? "TeamTrack blocked this request. Reload the page and try again." : "Could not delete this failure. Try again.";
      if (current()) setRemoval({ phase: "confirm", error: message });
    }
  };
  const close = () => { detailRequest.current += 1; setSelected(null); setDetail(null); setRemoval({ phase: "idle", error: null }); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Failure state" className="inline-flex rounded-lg border p-0.5">
          {(["open", "completed"] as const).map((value) => (
            <Button key={value} size="sm" variant={status === value ? "secondary" : "ghost"} aria-pressed={status === value} onClick={() => setStatus(value)}>
              {value === "open" ? "Open" : "Completed"}
            </Button>
          ))}
        </div>
        <label htmlFor="api-failure-environment" className="text-sm font-medium">Environment</label>
        <Select value={environment} onValueChange={setEnvironment}>
          <SelectTrigger id="api-failure-environment" aria-label="Environment" className="h-9 w-full sm:w-56"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All environments</SelectItem>
            {/* Keep the selected environment listed even after all of its failures expire. */}
            {[...new Set([...list.environments, ...(environment === ALL ? [] : [environment])])].sort().map((env) => <SelectItem key={env} value={env}>{env}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div role="status" aria-live="polite" className="empty:hidden">
        {list.phase === "loading" && <p className="text-sm text-muted-foreground">Loading API failures…</p>}
        {list.phase === "error" && (
          <div className="flex items-center gap-3 rounded-lg border border-destructive/40 p-3 text-sm">
            <span>Could not load API failures.</span>
            <Button size="sm" variant="outline" onClick={() => void load(null)}>Retry</Button>
          </div>
        )}
        {list.phase === "ready" && list.items.length === 0 && <Empty title={`No ${status} API failures.`} hint="Failures reported by this project's backends appear here." />}
      </div>
      {list.items.length > 0 && list.phase !== "loading" && (
        <ul className="divide-y rounded-xl border">
          {list.items.map((failure) => (
            <li key={failure.id}>
              <button
                type="button"
                aria-label={`Open details for ${failure.method} ${failure.route}, status ${failure.statusCode}, ${failure.environment}, ${fmtDateTime(failure.occurredAt)}`}
                onClick={() => void open(failure)}
                className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 px-3 py-2.5 text-left text-sm hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none sm:grid-cols-[7rem_1fr_4rem_8rem_5rem]"
              >
                <Badge variant="outline" className="justify-self-start">{failure.environment}</Badge>
                <span className="min-w-0 truncate font-mono text-xs">{failure.method} {failure.route}</span>
                <Badge variant={statusTone(failure.statusCode)} className="justify-self-end sm:justify-self-start">{failure.statusCode}</Badge>
                <span className="col-span-2 text-xs text-muted-foreground sm:col-span-1 sm:text-sm">{fmtDateTime(failure.occurredAt)}</span>
                <span className="text-right text-xs text-muted-foreground tabular-nums sm:text-sm">{duration(failure.durationMs)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {list.phase === "ready" && list.nextCursor && (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" disabled={list.loadingMore} onClick={() => void load(list.nextCursor)}>{list.loadingMore ? "Loading…" : "Load more"}</Button>
          {list.moreFailed && <p role="alert" className="text-sm text-destructive">Could not load more failures.</p>}
        </div>
      )}

      <Dialog open={selected !== null} onOpenChange={(next) => { if (!next) close(); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle className="break-all font-mono text-base">{selected.method} {selected.route}</DialogTitle>
                <DialogDescription>{selected.statusCode} · {selected.environment}</DialogDescription>
              </DialogHeader>
              {detail?.phase === "loading" && <p className="text-sm text-muted-foreground">Loading details…</p>}
              {detail?.phase === "error" && <p className="text-sm text-destructive">{detail.message}</p>}
              {detail?.phase === "ready" && (
                <>
                  <FailureDetails failure={detail.failure} />
                  {(!detail.failure.completedAt || canDelete) && (
                    <div className="flex flex-wrap items-center gap-3 border-t pt-4">
                      {!detail.failure.completedAt && <Button disabled={detail.completing || removal.phase === "deleting"} onClick={() => void markCompleted(detail.failure)}>{detail.completing ? "Marking…" : "Mark completed"}</Button>}
                      {canDelete && removal.phase === "idle" && <Button variant="destructive" disabled={detail.completing} onClick={() => setRemoval({ phase: "confirm", error: null })}>Delete</Button>}
                      {detail.completeError && <p role="alert" className="text-sm text-destructive">{detail.completeError}</p>}
                    </div>
                  )}
                  {canDelete && removal.phase !== "idle" && (
                    <div className="space-y-3 rounded-lg border border-destructive/40 p-3 text-sm">
                      <p>Delete this failure permanently? This cannot be undone.</p>
                      <div className="flex flex-wrap items-center gap-3">
                        <Button variant="destructive" disabled={removal.phase === "deleting"} onClick={() => void remove(detail.failure)}>{removal.phase === "deleting" ? "Deleting…" : "Delete permanently"}</Button>
                        <Button variant="outline" disabled={removal.phase === "deleting"} onClick={() => setRemoval({ phase: "idle", error: null })}>Cancel</Button>
                      </div>
                      {removal.error && <p role="alert" className="text-destructive">{removal.error}</p>}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function FailureDetails({ failure }: { failure: FailureDetail }) {
  const facts: [string, string][] = [
    ["Occurred", fmtDateTime(failure.occurredAt)],
    ["UTC time", failure.occurredAt],
    ["Duration", duration(failure.durationMs)],
    ...(failure.requestId ? [["Request ID", failure.requestId] as [string, string]] : []),
    ...(failure.completedAt ? [["Completed", fmtDateTime(failure.completedAt)] as [string, string]] : []),
  ];
  return (
    <div className="space-y-4 text-sm">
      <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1.5">
        {facts.map(([term, value]) => (
          <div key={term} className="contents"><dt className="text-muted-foreground">{term}</dt><dd className="break-all font-mono text-xs leading-5">{value}</dd></div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">Deleted after {fmtDateTime(failure.expiresAt)}</p>
      <Body label="Request body" present={"requestBody" in failure} value={failure.requestBody} />
      <Body label="Response body" present={"responseBody" in failure} value={failure.responseBody} />
    </div>
  );
}

/** JSON is shown as text; React escapes it, so markup in a body is never rendered. */
function Body({ label, present, value }: { label: string; present: boolean; value: unknown }) {
  return (
    <section className="space-y-1.5">
      <h3 className="font-medium">{label}</h3>
      {present
        ? <pre aria-label={label} className={cn("max-h-72 overflow-auto rounded-lg bg-muted p-3 font-mono text-xs leading-5 whitespace-pre-wrap break-all")}>{JSON.stringify(value, null, 2)}</pre>
        : <p className="text-muted-foreground">Body unavailable</p>}
    </section>
  );
}
