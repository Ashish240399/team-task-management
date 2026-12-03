"use client";
import { authenticatedFetch } from "@/lib/api-client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUp, Bot, FolderKanban, Loader2, LockKeyhole, MessageSquareText, ShieldCheck, Sparkles, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { conversationSchema, redactSecrets, type AssistantAvailability, type ChatMessage, type Conversation } from "@/lib/assistant/contracts";
import { FILE_ACCEPT, FILE_BYTES } from "@/lib/assistant/status-file";
import { CommandCard, SensitiveResult } from "./command-card";

const starters = [
  { icon: FolderKanban, text: "Which projects need attention?", hint: "Check status, deadlines and health" },
  { icon: Users, text: "Show my team's capacity", hint: "See people and remaining work" },
  { icon: Sparkles, text: "Help me create a project", hint: "Find the right admin controls" },
  { icon: MessageSquareText, text: "Help me plan a sprint", hint: "Start with a project and its plan" },
];

class AssistantRequestError extends Error {
  constructor(message: string, public readonly status: number) { super(message); }
}

async function readResponse(response: Response) {
  const body = await response.json();
  if (!response.ok) throw new AssistantRequestError(typeof body.error === "string" ? body.error : "The assistant is unavailable. Please try again.", response.status);
  return body;
}

function Message({ message, resultHref }: { message: ChatMessage; resultHref?: string }) {
  const isUser = message.role === "user";
  return (
    <div className={cn("flex min-w-0 gap-3", isUser && "justify-end")}>
      {!isUser && <span className="mt-1 flex size-8 shrink-0 items-center justify-center rounded-lg border bg-background text-primary"><Bot className="size-4" aria-hidden="true" /></span>}
      <div className={cn("min-w-0 max-w-[90%] space-y-3", isUser && "max-w-[85%]")}>
        <p className="text-xs font-medium text-muted-foreground">{isUser ? "You" : "Assistant"}</p>
        <div className={cn("whitespace-pre-wrap break-words rounded-2xl rounded-tl-sm bg-muted/60 px-4 py-3 text-sm leading-relaxed [overflow-wrap:anywhere]", isUser && "rounded-tl-2xl rounded-tr-sm bg-primary text-primary-foreground")}>
          {message.text}
        </div>
        {resultHref && !isUser && <Link href={resultHref} className="inline-block text-sm font-medium text-primary hover:underline">Open result</Link>}
        {message.handoffs.map(handoff => (
          <div key={`${handoff.operation}:${handoff.href}`} className="space-y-2 rounded-xl border bg-background p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><ShieldCheck className="size-3.5" aria-hidden="true" />Review in the application</div>
            <Link href={handoff.href} className="flex items-center justify-between gap-3 text-sm font-semibold text-primary hover:underline">{handoff.title}<ArrowRight className="size-4 shrink-0" aria-hidden="true" /></Link>
            <p className="text-xs leading-relaxed text-muted-foreground">{handoff.instructions}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AssistantView({ availability, adminName, projects = [] }: { projects?: { id: string; name: string }[]; availability: AssistantAvailability; adminName: string }) {
  const router = useRouter();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileMode, setFileMode] = useState<"summary" | "statuses">("statuses");
  const [project, setProject] = useState(projects.length === 1 ? projects[0].id : "");
  const fileInput = useRef<HTMLInputElement>(null);
  function clearFile() {
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
  }
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState("");
  const [unavailable, setUnavailable] = useState(false);
  const [pendingText, setPendingText] = useState("");
  const [sensitiveResult, setSensitiveResult] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const inFlight = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const messages = conversation?.messages ?? [];
  const command = conversation?.command;
  // Finished actions leave their receipt in chat; only actionable/unresolved cards stay open.
  const showCommand = command && !["succeeded", "cancelled"].includes(command.status) && (command.status !== "awaiting_browser" || messages.at(-1)?.text === command.result?.text);

  useEffect(() => {
    const abort = new AbortController();
    authenticatedFetch("/api/admin-assistant", { cache: "no-store", signal: abort.signal })
      .then(readResponse)
      .then(body => { if (!abort.signal.aborted) setConversation(body.conversation ? conversationSchema.parse(body.conversation) : null); })
      .catch(() => { if (!abort.signal.aborted) setError("Your chat could not be loaded. Refresh the page to try again."); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => { abort.abort(); controller.current?.abort(); };
  }, [availability.enabled]);

  useEffect(() => { if (messages.length || busy) end.current?.scrollIntoView({ block: "nearest" }); }, [messages.length, busy]);

  async function send() {
    const message = input.trim() || (file ? fileMode === "statuses" ? "Update task statuses from this file." : "Summarize this file." : "");
    if (file && fileMode === "statuses" && !project) return;
    if (!availability.enabled || loading || inFlight.current || !message || message.length > 4000) return;
    inFlight.current = true;
    setBusy(true); setError(""); setSensitiveResult(null); setPendingText(redactSecrets(message));
    const abort = new AbortController();
    controller.current = abort;
    try {
      const fields = { message, ...(conversation ? { conversationId: conversation.id } : {}) };
      let bodyInit: BodyInit = JSON.stringify(fields);
      if (file) {
        const form = new FormData();
        for (const [key, value] of Object.entries(fields)) form.set(key, value);
        form.set("file", file);
        form.set("mode", fileMode);
        if (fileMode === "statuses") form.set("projectId", project);
        bodyInit = form;
      }
      const response = await authenticatedFetch("/api/admin-assistant", { method: "POST", signal: abort.signal,
        headers: file ? undefined : { "content-type": "application/json" }, body: bodyInit });
      const body = await readResponse(response);
      const { sensitiveResult: secret, signedOut, ...publicConversation } = body;
      const next = conversationSchema.parse(publicConversation);
      if (!abort.signal.aborted) {
        setConversation(next); clearFile(); setInput(""); setUnavailable(false);
        if (typeof secret === "string") setSensitiveResult(secret);
        if (signedOut) window.location.assign("/login");
        else if (next.command?.status === "succeeded" && (conversation?.command?.id !== next.command.id || conversation.command.status !== "succeeded")) router.refresh();
      }
    } catch (e) {
      if (!abort.signal.aborted) {
        setError(e instanceof Error && e.name !== "ZodError" ? e.message : "The response could not be read. Please try again.");
        if (e instanceof AssistantRequestError && e.status === 404) setUnavailable(true);
      }
    } finally {
      inFlight.current = false;
      if (!abort.signal.aborted) { setBusy(false); setPendingText(""); composer.current?.focus(); }
    }
  }

  async function decide(decision: "confirm" | "cancel", secretValues?: Record<string, string>) {
    if (!conversation?.command || inFlight.current) return;
    inFlight.current = true; setBusy(true); setError(""); setSensitiveResult(null); setPendingText(decision === "confirm" ? "Confirm action" : "Cancel action");
    const abort = new AbortController(); controller.current = abort;
    try {
      const command = conversation.command;
      const body = await readResponse(await authenticatedFetch("/api/admin-assistant", { method: "PATCH", headers: { "content-type": "application/json" }, signal: abort.signal,
        body: JSON.stringify({ conversationId: conversation.id, commandId: command.id, revision: command.revision, decision, ...(secretValues ? { secretValues } : {}) }) }));
      if (!abort.signal.aborted) {
        const next = conversationSchema.parse(body.conversation);
        setConversation(next);
        if (typeof body.sensitiveResult === "string") setSensitiveResult(body.sensitiveResult);
        if (body.signedOut) window.location.assign("/login");
        else if (next.command?.status === "succeeded") router.refresh();
      }
    } catch (e) {
      if (!abort.signal.aborted) {
        setError(e instanceof Error && e.name !== "ZodError" ? e.message : "The action result could not be read. Check its status before trying again.");
        // A network failure can happen after execution. Restore the server's recorded status before another approval.
        try {
          const restored = await readResponse(await authenticatedFetch("/api/admin-assistant", { cache: "no-store", signal: abort.signal }));
          if (restored.conversation && !abort.signal.aborted) setConversation(conversationSchema.parse(restored.conversation));
        } catch { /* The same command ID remains in place; the server will refuse duplicate execution. */ }
      }
    } finally {
      inFlight.current = false;
      if (!abort.signal.aborted) { setBusy(false); setPendingText(""); composer.current?.focus(); }
    }
  }

  async function refreshBrowserResult() {
    const body = await readResponse(await authenticatedFetch("/api/admin-assistant", { cache: "no-store" }));
    if (body.conversation) setConversation(conversationSchema.parse(body.conversation));
    router.refresh();
  }

  async function clear() {
    if (!conversation || inFlight.current) return;
    inFlight.current = true; setClearing(true); setError("");
    try {
      await readResponse(await authenticatedFetch("/api/admin-assistant", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ conversationId: conversation.id }) }));
      setConversation(null); clearFile(); setInput(""); setSensitiveResult(null); setUnavailable(false); composer.current?.focus();
    } catch (e) { setError(e instanceof Error ? e.message : "The chat could not be cleared. Please try again."); }
    finally { inFlight.current = false; setClearing(false); }
  }

  const disabled = !availability.enabled || loading || busy || clearing;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary"><Sparkles className="size-5" aria-hidden="true" /></span>
          <div><h1 className="text-2xl font-semibold tracking-tight">Admin Assistant</h1><p className="mt-0.5 text-sm text-muted-foreground">A little less searching. A little more getting things done.</p></div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium text-muted-foreground"><ShieldCheck className="size-3.5" aria-hidden="true" />Admin access</span>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <section aria-label="Assistant chat" className="flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card shadow-sm">
          <div className="flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-6">
            <div className="flex items-center gap-2 text-sm font-medium"><span className={cn("size-2 rounded-full", availability.enabled ? "bg-emerald-500" : "bg-muted-foreground")} />{availability.enabled ? "Your admin workspace" : "Setup required"}</div>
            {conversation && <Button variant="ghost" size="sm" onClick={clear} disabled={loading || busy || clearing} aria-label="Clear chat">{clearing ? <Loader2 className="animate-spin" /> : <Trash2 />}Clear chat</Button>}
          </div>

          {!availability.enabled && <div className="m-4 space-y-1 rounded-xl border bg-muted/40 p-4 sm:mx-6"><p className="text-sm font-semibold">The assistant is not connected yet</p><p className="text-sm text-muted-foreground">{availability.reason}</p><p className="pt-1 text-xs text-muted-foreground">You can keep using all existing admin pages.</p></div>}

          <div className="max-h-[60dvh] min-h-80 flex-1 space-y-6 overflow-y-auto p-4 sm:min-h-96 sm:p-6" role="log" aria-label="Conversation" aria-live="polite" aria-busy={busy || loading}>
            {loading ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden="true" />Loading your conversation…</p> : !messages.length && !busy ? (
              <div className="py-4 sm:py-6">
                <div className="mb-6 space-y-2"><h2 className="text-xl font-semibold tracking-tight">What can I help with, {adminName.trim()}?</h2><p className="max-w-md text-sm leading-relaxed text-muted-foreground">Ask about your projects and team, or describe what you want to change. I’ll help you find the next step.</p></div>
                <div className="grid gap-2.5 sm:grid-cols-2">{starters.map(({ icon: Icon, text, hint }) => <button key={text} type="button" disabled={disabled} onClick={() => { setInput(text); composer.current?.focus(); }} className="group rounded-xl border p-4 text-left transition-colors hover:border-primary/40 hover:bg-primary/5 disabled:opacity-50"><Icon className="mb-3 size-4 text-primary" aria-hidden="true" /><span className="block text-sm font-medium">{text}</span><span className="mt-1 block text-xs text-muted-foreground">{hint}</span></button>)}</div>
              </div>
            ) : messages.map((message, index) => <Message key={index} message={message} resultHref={command?.status === "succeeded" && index === messages.length - 1 && message.text === command.result?.text ? command.result.href : undefined} />)}
            {busy && <><Message message={{ role: "user", text: pendingText, handoffs: [] }} /><p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden="true" />Preparing your reply…</p></>}
            <div ref={end} />
          </div>

          {showCommand && conversation && <div className="border-t p-4 sm:px-6"><CommandCard command={command} conversationId={conversation.id} busy={busy || loading || clearing} onDecision={decide} onBrowserComplete={refreshBrowserResult} /></div>}
          {sensitiveResult && <div className="border-t p-4 sm:px-6"><SensitiveResult value={sensitiveResult} onClose={() => setSensitiveResult(null)} /></div>}

          <form className="space-y-2 border-t p-4 sm:px-6" onSubmit={event => { event.preventDefault(); void send(); }}>
            {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
            {unavailable && <Button type="button" variant="outline" size="sm" onClick={() => { setConversation(null); setSensitiveResult(null); setError(""); setUnavailable(false); composer.current?.focus(); }}>Start new chat</Button>}
            <div className="flex flex-wrap items-center gap-2">
              <input ref={fileInput} type="file" accept={FILE_ACCEPT} aria-label="Attach an Excel, PDF or Markdown file" className="hidden" disabled={disabled}
                onChange={event => {
                  const chosen = event.target.files?.[0];
                  if (!chosen) return;
                  if (chosen.size > FILE_BYTES || !chosen.size) {
                    clearFile(); setError("Choose a nonempty file of at most 2 MiB."); return;
                  }
                  setError(""); setFile(chosen);
                }} />
              <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => fileInput.current?.click()}>{file ? "Replace file" : "Attach file"}</Button>
              {file && <><span className="break-all text-sm">{file.name}</span><Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={clearFile}>Remove file</Button></>}
            </div>
            {file && <fieldset disabled={disabled} className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-sm"><label htmlFor="attachment-mode">Use this file to</label>
                <select id="attachment-mode" className="rounded border bg-background p-1" value={fileMode} onChange={event => setFileMode(event.target.value as typeof fileMode)}>
                <option value="statuses">Update task statuses</option><option value="summary">Ask about the file</option>
              </select></div>
              {fileMode === "statuses" && <div className="flex flex-wrap items-center gap-2 text-sm"><label htmlFor="attachment-project">Project</label>
                <select id="attachment-project" className="max-w-full rounded border bg-background p-1" value={project} onChange={event => setProject(event.target.value)}>
                <option value="">Choose a project</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select></div>}
              <p className="text-xs text-muted-foreground">The attachment is sent to OpenAI. For status updates, include up to 30 task names. Excel analysis covers the first 1,000 rows per sheet.</p>
            </fieldset>}
            <div className="relative">
              <Textarea ref={composer} aria-label="Message the assistant" placeholder="Ask about a project, your team, or an admin task…" value={input} onChange={event => setInput(event.target.value)} disabled={disabled} maxLength={4000} rows={3} className="min-h-24 resize-none rounded-xl pr-14" onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); } }} />
              <Button type="submit" aria-label="Send message" size="icon" className="absolute bottom-3 right-3 size-8 rounded-lg" disabled={disabled || (!input.trim() && !file) || (!!file && fileMode === "statuses" && !project)}>{busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}</Button>
            </div>
            <div className="flex justify-between gap-3 text-[11px] text-muted-foreground"><span>Enter to send · Shift + Enter for a new line</span><span>{input.length.toLocaleString()} / 4,000</span></div>
          </form>
        </section>

        <aside className="space-y-4" aria-label="About the assistant">
          <div className="space-y-4 rounded-2xl border p-5"><div className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="size-4 text-primary" aria-hidden="true" />You stay in control</div><p className="text-sm leading-relaxed text-muted-foreground">Describe an Admin action. I’ll ask for any missing details, keep your answers, and prepare the exact change for review.</p><div className="border-t pt-3 text-xs leading-relaxed text-muted-foreground">Confirm here to carry out the action. You can correct details or cancel before it runs.</div></div>
          <div className="space-y-3 rounded-2xl border p-5"><div className="flex items-center gap-2 text-sm font-semibold"><LockKeyhole className="size-4 text-primary" aria-hidden="true" />A private workspace</div><p className="text-xs leading-relaxed text-muted-foreground">Chat access is tied to your Admin session. Chats expire after 7 days; clear a chat here at any time.</p><p className="text-xs leading-relaxed text-muted-foreground">Relevant messages and tool results are sent to OpenAI. Keep passwords and keys in the app’s secure controls.</p></div>
          <div className="px-2"><p className="mb-2 text-xs font-medium text-muted-foreground">Your admin pages</p>{[{ href: "/projects", label: "Projects & sprints" }, { href: "/users", label: "Team & logins" }, { href: "/approvals", label: "Approvals" }, { href: "/settings", label: "Settings & backups" }].map(link => <Link key={link.href} href={link.href} className="flex items-center justify-between rounded-lg py-2 text-sm text-muted-foreground hover:text-foreground">{link.label}<ArrowRight className="size-3.5" aria-hidden="true" /></Link>)}</div>
        </aside>
      </div>
    </div>
  );
}
