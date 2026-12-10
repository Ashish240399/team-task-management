"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { authenticatedFetch } from "@/lib/api-client";
import { redirectToLogin } from "@/lib/session-navigation";
import { Dialog as DialogPrimitive } from "radix-ui";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { APP_VERSION } from "@/lib/build-version";
import { refreshDeployment, shouldAutoRefresh } from "@/lib/deployment-refresh";

export function DeploymentUpdates() {
  const isLogin = usePathname() === "/login";
  const [available, setAvailable] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [modalRevision, setModalRevision] = useState(0);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || isLogin) return;
    let mounted = true;
    let interacted = false;
    let detected = false;
    let request: AbortController | null = null;
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
    const markInteraction = () => { interacted = true; };
    const check = async (initial = false) => {
      if (!mounted || detected || request || document.visibilityState !== "visible") return;
      const controller = new AbortController();
      request = controller;
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        // Ordinary fetch is deliberately unpinned to an old Next.js deployment.
        const response = await authenticatedFetch("/api/app-version", { cache: "no-store", signal: controller.signal });
        if (!response.ok) return;
        const body: unknown = await response.json();
        if (!mounted || controller.signal.aborted || !body || typeof body !== "object" || !("version" in body)) return;
        if ("sessionExpiresAt" in body && typeof body.sessionExpiresAt === "number" && Number.isFinite(body.sessionExpiresAt)
          && "serverNow" in body && typeof body.serverNow === "number" && Number.isFinite(body.serverNow)) {
          clearTimeout(expiryTimer);
          const remaining = body.sessionExpiresAt - body.serverNow;
          if (remaining <= 0) { redirectToLogin(); return; }
          expiryTimer = setTimeout(() => redirectToLogin(), Math.min(remaining, 86_400_000));
        }
        const version = body.version;
        if (typeof version !== "string" || !version.trim() || version.length > 200 || version === APP_VERSION) return;
        detected = true;
        if (initial && !interacted && shouldAutoRefresh(version)) {
          try { await refreshDeployment(version); }
          catch { if (mounted) setAvailable(version); }
        } else setAvailable(version);
      } catch { /* Offline, expired requests and transient errors are retried later. */ }
      finally { clearTimeout(timeout); request = null; }
    };
    const resume = () => { void check(); };
    const interactions = ["pointerdown", "keydown", "input", "touchstart"] as const;
    for (const event of interactions) window.addEventListener(event, markInteraction, true);
    window.addEventListener("focus", resume);
    window.addEventListener("online", resume);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", resume);
    const interval = setInterval(resume, 30_000);
    void check(true);
    return () => {
      mounted = false;
      request?.abort();
      clearInterval(interval);
      clearTimeout(expiryTimer);
      for (const event of interactions) window.removeEventListener(event, markInteraction, true);
      window.removeEventListener("focus", resume);
      window.removeEventListener("online", resume);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [isLogin]);

  useEffect(() => {
    if (!available) return;
    // An earlier async action can mount an app dialog after this prompt. Radix
    // orders focus/pointer layers by mount order, independently of CSS z-index.
    const seen = new WeakSet<Element>();
    const selector = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';
    const observer = new MutationObserver(records => {
      let newerLayer = false;
      for (const record of records) for (const node of record.addedNodes) {
        if (!(node instanceof Element)) continue;
        const layers = [...(node.matches(selector) ? [node] : []), ...node.querySelectorAll(selector)];
        for (const layer of layers) if (!layer.closest("[data-deployment-update]") && !seen.has(layer)) {
          seen.add(layer);
          newerLayer = true;
        }
      }
      if (newerLayer) setModalRevision(revision => revision + 1);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [available]);

  if (!available) return null;
  return <DialogPrimitive.Root key={modalRevision} open onOpenChange={() => {}}>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-[1000] bg-black/60 backdrop-blur-sm" />
      <DialogPrimitive.Content data-deployment-update role="alertdialog" className="fixed left-1/2 top-1/2 z-[1001] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 space-y-4 glass rounded-xl border border-(--glass-edge) p-6 text-card-foreground outline-none"
        onEscapeKeyDown={event => event.preventDefault()} onPointerDownOutside={event => event.preventDefault()} onInteractOutside={event => event.preventDefault()}>
        <div className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary"><RefreshCw aria-hidden="true" className="size-5" /></div>
        <DialogPrimitive.Title className="text-lg font-semibold">A new version is available</DialogPrimitive.Title>
        <DialogPrimitive.Description className="space-y-2 text-sm text-muted-foreground" asChild>
          <div><p>TeamTrack has been updated. Refresh this page to continue with the latest version.</p><p className="mt-2">Refreshing will discard unsaved form changes. Saved work and running timers will remain available.</p></div>
        </DialogPrimitive.Description>
        <Button className="w-full" loading={refreshing} onClick={async () => {
          if (refreshing) return;
          setRefreshing(true);
          try { await refreshDeployment(available); }
          catch { /* Keep the mandatory prompt available for another refresh attempt. */ }
          finally { setRefreshing(false); }
        }}><RefreshCw aria-hidden="true" />Refresh now</Button>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>;
}
