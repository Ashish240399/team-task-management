"use client";
import { useEffect, useRef, useState } from "react";
import { BellRing } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { deletePushSubscriptionAction, savePushSubscriptionAction } from "@/app/actions/admin";
import { cn } from "@/lib/utils";

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

/** NTF-3: opt in to browser push on this device. Hidden where push isn't available. */
export function PushToggle({ compact, desiredState }: { compact?: boolean; desiredState?: boolean }) {
  const [supported, setSupported] = useState(false);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [subscriptionState, setSubscriptionState] = useState<"loading" | "ready" | "error">("loading");
  const inFlight = useRef(false);

  useEffect(() => {
    if (!KEY || !("serviceWorker" in navigator) || !("PushManager" in window)) return;
    setSupported(true);
    let mounted = true;
    navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).then((s) => {
      if (mounted) { setOn(!!s); setSubscriptionState("ready"); }
    }).catch(() => { if (mounted) setSubscriptionState("error"); });
    return () => { mounted = false; };
  }, []);

  if (!supported) return null;

  const toggle = async (next: boolean) => {
    if (subscriptionState !== "ready" || inFlight.current || desiredState !== undefined && (next !== desiredState || on === desiredState)) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      if (next) {
        const perm = await Notification.requestPermission();
        if (perm !== "granted") throw new Error("Notifications are blocked for this site in your browser settings.");
        const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(KEY!) });
        const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
        const r = await savePushSubscriptionAction(json);
        if (!r.ok) throw new Error(r.error);
        toast.success("Push notifications on for this device");
      } else {
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          const r = await deletePushSubscriptionAction(sub.endpoint);
          if (!r.ok) throw new Error(r.error);
          if (!(await sub.unsubscribe())) throw new Error("Couldn't disable push notifications in this browser.");
        }
        toast.success("Push notifications off");
      }
      setOn(next);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't change push notifications");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <><Label className={cn("flex items-center gap-2 font-normal", compact ? "px-1 py-1 text-sm" : "rounded-lg border p-3")} onClick={(e) => e.stopPropagation()}>
      <BellRing className="size-4 text-muted-foreground" />
      <span className="flex-1">Push notifications</span>
      <Switch checked={on} disabled={busy || subscriptionState !== "ready" || desiredState !== undefined && on === desiredState} onCheckedChange={toggle} />
    </Label>{desiredState !== undefined && <p role="status" className="text-xs text-muted-foreground">{subscriptionState === "loading" ? "Checking this device's notification subscription…" : subscriptionState === "error" ? "Could not check this device's notification subscription. Refresh to try again." : on === desiredState ? `Push notifications are already ${on ? "on" : "off"} for this device.` : `Set push notifications ${desiredState ? "on" : "off"} for this device.`}</p>}</>
  );
}
