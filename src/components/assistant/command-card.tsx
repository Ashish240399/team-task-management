"use client";
import { TaskImportPanel } from "@/components/projects/task-import";
import { authenticatedFetch } from "@/lib/api-client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { generatePasswordAction } from "@/app/actions/users";
import { PushToggle } from "@/components/shell/push-toggle";
import { commandPreviewSchema, type CommandPreview } from "@/lib/assistant/command-contracts";

type CommandCardProps = {
  command: CommandPreview;
  busy?: boolean;
  conversationId?: string;
  onBrowserComplete?: () => void | Promise<void>;
  onDecision: (decision: "confirm" | "cancel", secretValues?: Record<string, string>) => Promise<void> | void;
};

const statusText: Record<CommandPreview["status"], string> = {
  needs_input: "More information needed", ready: "Review before confirming", running: "Action running",
  succeeded: "Action completed", failed: "Action failed", cancelled: "Action cancelled",
  stale: "Preview changed", unknown: "Outcome uncertain", awaiting_browser: "Ready for browser action",
};
const labelKey = (label: string) => label.replace(/[^a-z0-9]/gi, "").toLowerCase();

/** A fresh preview cannot inherit secure input or browser-control state from an older revision. */
export function CommandCard(props: CommandCardProps) {
  return <CommandCardBody key={`${props.command.id}:${props.command.revision}:${props.command.status}`} {...props} />;
}

function CommandCardBody({ command, busy = false, conversationId, onDecision, onBrowserComplete }: CommandCardProps) {
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [generating, setGenerating] = useState<string | null>(null);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const disabled = busy || pending || generating !== null;
  const ready = command.status === "ready";
  const cancellable = ready || command.status === "needs_input" || command.status === "stale";
  const browserReady = command.status === "awaiting_browser" && Boolean(command.browser);
  const missingSecret = command.secureInputs.some(field => field.required && !secrets[field.name]);
  const hiddenLabels = new Set([...command.secretFields, ...command.secureInputs.flatMap(field => [field.name, field.label])].map(labelKey));
  const visibleFields = command.display.filter(field => !hiddenLabels.has(labelKey(field.label)) && field.value.trim() !== "");
  const safeResult = commandPreviewSchema.shape.result.safeParse(command.result);

  async function generate(name: string) {
    if (disabled || inFlight.current || !["password", "newPassword"].includes(name)) return;
    inFlight.current = true;
    setGenerating(name); setError("");
    try {
      const result = await generatePasswordAction();
      if (!result.ok) throw new Error("Generation failed");
      setSecrets(previous => ({ ...previous, [name]: result.data }));
    } catch {
      setError("A password could not be generated. Try again or enter one in the secure field.");
    } finally {
      inFlight.current = false; setGenerating(null);
    }
  }

  async function decide(decision: "confirm" | "cancel") {
    if (disabled || inFlight.current || decision === "confirm" && (!ready || missingSecret)) return;
    inFlight.current = true;
    setPending(true); setError("");
    const secureValues = Object.fromEntries(command.secureInputs.filter(field => secrets[field.name]).map(field => [field.name, secrets[field.name]]));
    setSecrets({});
    try {
      if (decision === "confirm" && Object.keys(secureValues).length) await onDecision(decision, secureValues);
      else await onDecision(decision);
    } catch {
      setError("This decision could not be completed. Check the command status before trying again.");
    } finally {
      inFlight.current = false; setPending(false);
    }
  }

  return (
    <section aria-label={`Command: ${command.title}`} className="space-y-4 rounded-xl border bg-background p-4">
      <div className="space-y-1"><h3 className="text-sm font-semibold">{command.title}</h3><p className="text-xs font-medium text-muted-foreground">{statusText[command.status]}</p></div>
      {visibleFields.length > 0 && <dl className="grid gap-2 text-sm">{visibleFields.map((field, index) => <div key={`${field.label}:${index}`} className="grid gap-1 sm:grid-cols-[minmax(7rem,1fr)_2fr]"><dt className="text-muted-foreground">{field.label}</dt><dd className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{field.value}</dd></div>)}</dl>}
      {command.missing.length > 0 && <div className="space-y-2 text-sm"><p>Reply in chat with the missing information:</p><ul className="list-inside list-disc space-y-1">{command.missing.map((field, index) => <li key={`${field.field}:${index}`}>{field.message}</li>)}</ul></div>}
      {command.result && !browserReady && <p className="text-sm leading-relaxed">{command.result.text}</p>}
      {safeResult.success && safeResult.data?.href && !browserReady && <a href={safeResult.data.href} className="inline-block text-sm font-medium text-primary hover:underline">Open result</a>}
      {browserReady && <div className="space-y-3"><p className="text-sm text-muted-foreground">Complete this action using the control below.</p>{command.browser === "push" ? <><PushToggle desiredState={command.operation === "savePushSubscriptionAction"} /><p className="text-xs text-muted-foreground">The switch shows this device&apos;s subscription. If the control is unavailable, check browser notification support and configuration.</p></> : command.browser === "xlsx" ? typeof command.fields.projectId === "string" && conversationId ? <TaskImportPanel projectId={command.fields.projectId} assistant={{ conversationId, commandId: command.id }} disabled={disabled} onComplete={onBrowserComplete} onCancel={() => onDecision("cancel")} /> : <p>Open this import from its conversation.</p> : <BrowserDownload csv={command.browser === "csv"} conversationId={conversationId} commandId={command.id} />}</div>}
      {(ready || cancellable) && <form className="space-y-3" onSubmit={event => { event.preventDefault(); void decide("confirm"); }}>
        {ready && command.secureInputs.length > 0 && <fieldset disabled={disabled} className="space-y-3"><legend className="mb-2 text-xs text-muted-foreground">Enter the password in this card (or Generate one), then choose Confirm action. Passwords are used only for this confirmation.</legend>{command.secureInputs.map(field => <div key={field.name} className="space-y-2"><label className="block space-y-1 text-sm"><span>{field.label}</span><Input type="password" name={field.name} value={secrets[field.name] ?? ""} required={field.required} maxLength={1000} autoComplete={field.name === "currentPassword" ? "current-password" : "new-password"} onChange={event => setSecrets(previous => ({ ...previous, [field.name]: event.target.value }))} /></label>{["password", "newPassword"].includes(field.name) && <Button type="button" variant="outline" disabled={disabled} loading={generating === field.name} aria-label={field.name === "newPassword" ? "Generate new password" : "Generate password"} onClick={() => void generate(field.name)}>Generate</Button>}</div>)}</fieldset>}
        <div className="flex flex-wrap gap-2">{ready && <Button type="submit" disabled={disabled || missingSecret} loading={pending}>Confirm action</Button>}{cancellable && <Button type="button" variant="outline" disabled={disabled} onClick={() => void decide("cancel")}>Cancel</Button>}</div>
      </form>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}

function csvFilename(disposition: string | null) {
  const match = disposition?.match(/(?:^|;)\s*filename=(?:"([^"]+)"|([^;\s]+))/i);
  const filename = match?.[1] ?? match?.[2];
  return filename && /^[a-z0-9][a-z0-9._ -]{0,119}\.csv$/i.test(filename) ? filename : "report.csv";
}

function BrowserDownload({ csv, conversationId, commandId }: { csv: boolean; conversationId?: string; commandId: string }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const endpoint = csv ? conversationId && /^[a-f\d]{24}$/i.test(conversationId) ? `/api/admin-assistant/report?conversationId=${encodeURIComponent(conversationId)}&commandId=${encodeURIComponent(commandId)}` : undefined : "/api/export";

  async function download() {
    if (inFlight.current || done || !endpoint) return;
    inFlight.current = true; setBusy(true); setError("");
    let url: string | undefined;
    try {
      const response = await authenticatedFetch(endpoint, { cache: "no-store", credentials: "same-origin" });
      if (!response.ok) throw new Error("Download failed");
      url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = csv ? csvFilename(response.headers.get("content-disposition")) : `teamtrack-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      try { link.click(); } finally { link.remove(); }
      setDone(true);
    } catch {
      setError(`The ${csv ? "CSV report" : "backup"} could not be downloaded. Check your session and try again.`);
    } finally {
      if (url) URL.revokeObjectURL(url);
      inFlight.current = false; setBusy(false);
    }
  }

  return <div className="space-y-2"><Button type="button" disabled={busy || done || !endpoint} loading={busy} onClick={() => void download()}>{csv ? "Download CSV report" : "Download backup"}</Button>{!endpoint && <p className="text-xs text-muted-foreground">Open this command from its conversation to download the report.</p>}{done && <p role="status" className="text-sm">{csv ? "CSV report downloaded." : "Backup downloaded."}</p>}{error && <p role="alert" className="text-sm text-destructive">{error}</p>}</div>;
}

/** Render outside the conversation log; the parent must discard value when onClose runs. */
export function SensitiveResult({ value, onClose }: { value: string; onClose: () => void }) {
  return <SensitiveResultBody key={value} value={value} onClose={onClose} />;
}

function SensitiveResultBody({ value, onClose }: { value: string; onClose: () => void }) {
  const [revealed, setRevealed] = useState(false);
  const [closed, setClosed] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const close = useRef(onClose);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    timer.current = setTimeout(() => { setClosed(true); close.current(); }, 30_000);
    return () => clearTimeout(timer.current);
  }, []);

  function clear() {
    clearTimeout(timer.current); setClosed(true); close.current();
  }
  async function copy() {
    try { await navigator.clipboard.writeText(value); setCopyStatus("Password copied."); }
    catch { setCopyStatus("The password could not be copied."); }
  }
  if (closed) return null;
  return <section aria-label="Private password result" className="space-y-3 rounded-xl border bg-background p-4">
    <div className="space-y-1"><h3 className="text-sm font-semibold">Private password result</h3><p className="text-xs text-muted-foreground">Clears after 30 seconds. This value is not saved in your chat.</p></div>
    <p className="break-all rounded-lg bg-muted p-3 font-mono text-sm" aria-label={revealed ? undefined : "Hidden password"}>{revealed ? value : "••••••••••••"}</p>
    <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={() => setRevealed(current => !current)}>{revealed ? "Hide password" : "Reveal password"}</Button><Button type="button" variant="outline" onClick={() => void copy()}>Copy password</Button><Button type="button" variant="ghost" onClick={clear}>Clear password</Button></div>
    {copyStatus && <p className="text-xs text-muted-foreground">{copyStatus}</p>}
  </section>;
}
