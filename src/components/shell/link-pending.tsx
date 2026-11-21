"use client";
import { useLinkStatus } from "next/link";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Must render inside a <Link>. While that link's page is loading it swaps the
 * icon for a spinner, so the tap feels acknowledged even on a cold start.
 */
export function LinkIcon({ icon: Icon, className }: { icon: React.ComponentType<{ className?: string }>; className?: string }) {
  const { pending } = useLinkStatus();
  return pending ? <Loader2 aria-hidden className={cn(className, "animate-spin")} /> : <Icon className={className} />;
}

/** Thin animated bar at the top of a link (or anywhere inside one) while it's loading. */
export function LinkPendingBar() {
  const { pending } = useLinkStatus();
  return pending ? <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-0.5 animate-pulse bg-primary" /> : null;
}
