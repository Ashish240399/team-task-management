"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Empty } from "./section";
import { markReadAction } from "@/app/actions/notifications";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

type N = { id: string; type: string; text: string; href: string | null; isRead: boolean; createdAt: string };

export function NotificationsView({ items }: { items: N[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const unread = items.filter((n) => !n.isRead).length;
  const read = (id?: string) => start(async () => { await markReadAction(id); router.refresh(); });

  if (!items.length) return <Empty icon={<Bell className="size-8" />} title="No notifications" hint="Assignments, QA results, mentions and dependency updates show up here." />;
  return (
    <div className="space-y-3">
      {unread > 0 && <div className="flex justify-end"><Button variant="outline" size="sm" disabled={pending} onClick={() => read()}><CheckCheck />Mark all as read</Button></div>}
      <Card className="gap-0 divide-y p-0">
        {items.map((n) => {
          const body = (
            <>
              <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.isRead ? "bg-transparent" : "bg-primary")} />
              <span className="min-w-0 flex-1">
                <span className={cn("block text-sm", !n.isRead && "font-medium")}>{n.text}</span>
                <span className="text-xs text-muted-foreground">{timeAgo(n.createdAt)}</span>
              </span>
            </>
          );
          const cls = "flex gap-3 px-4 py-3 hover:bg-muted/50";
          return n.href ? (
            <Link key={n.id} href={n.href} className={cls} onClick={() => !n.isRead && read(n.id)}>{body}</Link>
          ) : (
            <button key={n.id} className={cn(cls, "w-full text-left")} onClick={() => !n.isRead && read(n.id)}>{body}</button>
          );
        })}
      </Card>
    </div>
  );
}
