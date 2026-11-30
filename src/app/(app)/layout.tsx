import { canViewAll } from "@/lib/domain/permissions";
import { Suspense } from "react";
import { requireUser } from "@/server/auth";
import { runningTimers, unreadCount } from "@/server/queries";
import { approvalsCount } from "@/server/insights";
import { AppShell } from "@/components/shell/app-shell";
import { WorkProvider } from "@/components/work/work-provider";
import { LegacyItemRedirect } from "@/components/work/legacy-item-redirect";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireUser();
  const [running, unread, approvals] = await Promise.all([runningTimers(me), unreadCount(me), canViewAll(me) ? approvalsCount() : Promise.resolve(0)]);
  return (
    <Suspense>
      <WorkProvider userId={me.id} running={running}>
        <AppShell me={me} unread={unread} approvals={approvals}>{children}</AppShell>
        <LegacyItemRedirect />
      </WorkProvider>
    </Suspense>
  );
}
