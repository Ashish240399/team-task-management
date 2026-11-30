"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Bell, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Empty } from "./section";
import { markReadAction } from "@/app/actions/notifications";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

type N = { id: string; type: string; text: string; href: string | null; isRead: boolean; createdAt: string };

export function NotificationsView({ items, readOnly = false }: { items: N[]; readOnly?: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set());
  const attempted = useRef(new Set<string>());
  const readQueue = useRef<Promise<unknown>>(Promise.resolve());
  const isRead = (n: N) => n.isRead || readIds.has(n.id);
  const saveRead = useCallback((ids?: string[]) => {
    const operation = readQueue.current.then(async () => {
    try {
      const result = await markReadAction(ids);
      if (!result.ok) { toast.error(result.error); return false; }
      setReadIds((previous) => new Set([...previous, ...(ids ?? items.map((n) => n.id))]));
      window.dispatchEvent(new CustomEvent("teamtrack:notifications-read", { detail: result.data }));
      return true;
    } catch { toast.error("Could not mark notifications as read. Check your connection and try again."); return false; }
    });
    readQueue.current = operation;
    return operation;
  }, [items]);
  useEffect(() => {
    if (readOnly) return;
    const ids = items.filter((n) => !n.isRead && !attempted.current.has(n.id)).map((n) => n.id);
    if (!ids.length) return;
    ids.forEach((id) => attempted.current.add(id));
    start(async () => { await saveRead(ids); });
  }, [items, saveRead, readOnly]);
  const read = (ids?: string[]) => start(async () => { await saveRead(ids); });

  if (!items.length) return <Empty icon={<Bell className="size-8" />} title="No notifications" hint="Assignments, QA results, mentions and dependency updates show up here." />;
  return (
    <div className="space-y-3">
      {!readOnly && <div className="flex justify-end"><Button variant="outline" size="sm" loading={pending} onClick={() => read()}><CheckCheck />Mark all as read</Button></div>}
      <Card className="gap-0 divide-y p-0">
        {items.map((n) => {
          const body = (
            <>
              <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", isRead(n) ? "bg-transparent" : "bg-primary")} />
              <span className="min-w-0 flex-1">
                <span className={cn("block text-sm", !isRead(n) && "font-medium")}>{n.text}</span>
                <span className="text-xs text-muted-foreground">{timeAgo(n.createdAt)}</span>
              </span>
            </>
          );
          const cls = "flex gap-3 px-4 py-3 hover:bg-muted/50";
          return n.href ? (
            <Link key={n.id} href={n.href} className={cls} onClick={(event) => {
              if (readOnly || isRead(n)) return;
              event.preventDefault();
              start(async () => { if (await saveRead([n.id])) router.push(n.href!); });
            }}>{body}</Link>
          ) : (
            <button key={n.id} className={cn(cls, "w-full text-left")} onClick={() => !readOnly && !isRead(n) && read([n.id])}>{body}</button>
          );
        })}
      </Card>
    </div>
  );
}
