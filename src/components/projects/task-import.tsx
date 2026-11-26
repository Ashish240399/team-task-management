"use client";
import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileSpreadsheet } from "lucide-react";
import { authenticatedFetch } from "@/lib/api-client";
import { TASK_IMPORT_HEADERS, TASK_IMPORT_MAX_BYTES, type ImportAssistant, type ImportIssue, type ImportPreview, type ImportReceipt } from "@/lib/task-import";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

type Props = { projectId: string; assistant?: ImportAssistant; disabled?: boolean; onComplete?: () => void | Promise<void>; onCancel?: () => void | Promise<void> };
export function TaskImportPanel({ projectId, assistant, disabled = false, onComplete, onCancel }: Props) {
  const inputId = useId(); const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [receipt, setReceipt] = useState<ImportReceipt | null>(null);
  const [issues, setIssues] = useState<ImportIssue[]>([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const blocked = pending || disabled;
  async function request(work: () => Promise<void>) {
    if (blocked || inFlight.current) return;
    inFlight.current = true; setPending(true); setError(""); setIssues([]); setStatus("");
    try { await work(); }
    catch (error) { setError(error instanceof Error ? error.message : "This import request failed. Please try again."); }
    finally { inFlight.current = false; setPending(false); }
  }
  async function download() {
    await request(async () => {
      const response = await authenticatedFetch(`/api/task-import/template?projectId=${encodeURIComponent(projectId)}`, { cache: "no-store" });
      if (!response.ok) { const body = await response.json(); throw new Error(body.error ?? "The template could not be downloaded."); }
      const url = URL.createObjectURL(await response.blob()); const link = document.createElement("a");
      link.href = url; link.download = "teamtrack-task-template.xlsx"; document.body.appendChild(link);
      try { link.click(); } finally { link.remove(); URL.revokeObjectURL(url); }
    });
  }
  async function review() {
    if (!file) return;
    await request(async () => {
      setPreview(null); setReceipt(null);
      if (!/\.xlsx$/i.test(file.name) || file.size > TASK_IMPORT_MAX_BYTES) throw new Error("Choose an .xlsx file of at most 2 MiB.");
      const form = new FormData(); form.set("projectId", projectId); form.set("file", file);
      if (assistant) { form.set("conversationId", assistant.conversationId); form.set("commandId", assistant.commandId); }
      const response = await authenticatedFetch("/api/task-import", { method: "POST", body: form }); const body = await response.json();
      if (!response.ok) { setIssues(body.issues ?? []); throw new Error(body.error ?? "The workbook could not be reviewed."); }
      setPreview(body.preview);
    });
  }
  async function decide(decision: "confirm" | "cancel") {
    await request(async () => {
      if (!preview) { if (decision === "cancel") await onCancel?.(); return; }
      const response = await authenticatedFetch("/api/task-import", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ draftId: preview.id, decision }) }); const body = await response.json();
      if (!response.ok) { setIssues(body.issues ?? []); if ([409, 422].includes(response.status)) setPreview(null); throw new Error(body.error ?? "Check the import result before retrying confirmation."); }
      setPreview(null); setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      if (decision === "confirm") { setReceipt(body.receipt); setStatus(`${body.receipt.count} task${body.receipt.count === 1 ? "" : "s"} imported.`); }
      else setStatus("Import cancelled. No tasks were created.");
      try { await onComplete?.(); } catch { setError("The import result was saved. Refresh the page to update this view."); }
    });
  }
  return <section aria-label="Import tasks from XLSX" className="min-w-0 space-y-4">
    <p className="text-sm text-muted-foreground">Fill the Tasks sheet with one task per row. Required values are Title, Sprint, Estimate Hours, Development Start and Development Finish. Maximum 200 tasks / 2 MiB.</p>
    <p className="text-sm text-muted-foreground">Assignee Username is optional. Leave it blank so a project developer can take and start the task. Use the References sheet for sprint names, development dates and developer usernames in this project.</p>
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">XLSX format and example</h3>
      <p className="text-xs text-muted-foreground">Name the sheet Tasks. Keep these exact headers in row 1, in this order, including columns with blank values. The example dates must be replaced with development working days from your selected sprint.</p>
      <div className="max-w-full overflow-x-auto rounded-lg border" role="region" aria-label="XLSX column format" tabIndex={0}>
        <table className="w-full text-left text-xs">
          <thead><tr>{TASK_IMPORT_HEADERS.map(header => <th key={header} scope="col" className="whitespace-nowrap border-b bg-muted px-3 py-2">{header}</th>)}</tr></thead>
          <tbody><tr>{["Build login page", "Sprint 1", "", "4", "2026-11-30", "2026-12-01", "Accept valid logins", "medium", "yes", "original", "", ""].map((value, index) => <td key={TASK_IMPORT_HEADERS[index]} className="whitespace-nowrap px-3 py-2">{value || <span className="text-muted-foreground">(blank)</span>}</td>)}</tr></tbody>
        </table>
      </div>
      <ul className="list-inside list-disc space-y-1 text-xs text-muted-foreground">
        <li>Estimate Hours must be positive, in 0.25-hour steps, up to 500. Assigned work must fit the capacity of the developer.</li>
        <li>Use YYYY-MM-DD dates or Excel date cells within the Development working days of the sprint. Finish must be on or after start.</li>
        <li>Priority accepts low, medium (default), high or critical. QA Required accepts yes/true (default) or no/false.</li>
        <li>Origin accepts original (default), late_stakeholder or late_missed. Requested By and Requested At default to the uploading admin and upload time. Requested At accepts YYYY-MM-DD or an ISO timestamp with timezone up to the current time.</li>
        <li>Description is optional. Use plain values, with unique task titles per sprint.</li>
      </ul>
    </div>
    <Button type="button" variant="outline" disabled={blocked} onClick={() => void download()}>Download XLSX template</Button>
    {!receipt && <div className="space-y-2"><label htmlFor={inputId} className="text-sm font-medium">Task workbook (.xlsx)</label><Input ref={fileInput} id={inputId} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={blocked} onChange={event => { setFile(event.target.files?.[0] ?? null); setPreview(null); setError(""); setIssues([]); setReceipt(null); setStatus(""); }} /><Button type="button" disabled={blocked || !file} loading={pending} onClick={() => void review()}>Review workbook</Button></div>}
    {error && <div role="alert" className="space-y-2 rounded-lg border border-destructive/40 p-3 text-sm text-destructive"><p>{error}</p>{issues.length > 0 && <ul className="max-h-48 list-inside list-disc space-y-1 overflow-y-auto">{issues.map((issue, i) => <li key={i}>{issue.row ? `Row ${issue.row} · ` : ""}{issue.field}: {issue.message}</li>)}</ul>}</div>}
    {preview && <div className="space-y-3">
      <p className="text-sm font-semibold">Review {preview.rows.length} task{preview.rows.length === 1 ? "" : "s"} for {preview.projectName}</p>
      <p className="text-xs text-muted-foreground">No tasks have been created. Confirm within 10 minutes; changed planning records require a fresh upload.</p>
      <div className="max-h-80 space-y-3 overflow-y-auto rounded-lg border p-3">{preview.rows.map(row => <article key={row.row} className="space-y-1 border-b pb-3 text-sm last:border-0 last:pb-0">
        <h4 className="font-semibold">{row.input.title}</h4>
        <p className="text-xs text-muted-foreground">Row {row.row} · {row.sprint} · {row.assigneeUsername || "Unassigned"} · {row.input.estimateHours} h</p>
        <p>{row.input.plannedStartDate} → {row.input.plannedFinishDate}</p>
        <p>Priority: {row.input.priority} · QA: {row.input.qaRequired ? "Required" : "Not required"} · Origin: {row.input.origin}</p>
        {row.input.description && <p className="whitespace-pre-wrap break-words">{row.input.description}</p>}
        <p className="text-xs text-muted-foreground">Requested by {row.input.requestedBy} · {row.input.requestedAt}</p>
      </article>)}</div>
      <Button type="button" disabled={blocked} loading={pending} onClick={() => void decide("confirm")}>Confirm import ({preview.rows.length} task{preview.rows.length === 1 ? "" : "s"})</Button>
    </div>}
    {!receipt && (preview || onCancel) && <Button type="button" variant="outline" disabled={blocked} onClick={() => void decide("cancel")}>Cancel import</Button>}
    {status && <p role="status" className="rounded-lg border p-3 text-sm">{status}</p>}
    {receipt && <a href={receipt.href} className="block text-sm font-medium text-primary underline">View imported tasks</a>}
    <p className="text-xs text-muted-foreground">Your XLSX is read in memory and discarded. The uploaded file is never saved to the database or file storage.</p>
  </section>;
}

export function TaskImportButton({ projectId, disabled }: { projectId: string; disabled?: boolean }) {
  const router = useRouter(); const [open, setOpen] = useState(false);
  return <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button type="button" variant="outline" size="sm" disabled={disabled} title={disabled ? "Create a sprint first" : undefined}><FileSpreadsheet />Import XLSX</Button></DialogTrigger><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>Import tasks from XLSX</DialogTitle><DialogDescription>Review every task before creating it in this project.</DialogDescription></DialogHeader>{open && <TaskImportPanel projectId={projectId} onComplete={() => router.refresh()} />}</DialogContent></Dialog>;
}
