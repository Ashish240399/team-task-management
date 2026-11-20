import { Suspense } from "react";
import { requireUser } from "@/server/auth";
import { runningTimer, unreadCount } from "@/server/queries";
import { AppShell } from "@/components/shell/app-shell";
import { WorkProvider } from "@/components/work/work-provider";
import { ItemDrawer } from "@/components/work/item-drawer";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireUser();
  const [running, unread] = await Promise.all([runningTimer(me), unreadCount(me)]);
  return (
    <Suspense>
      <WorkProvider userId={me.id} running={running}>
        <AppShell me={me} unread={unread}>{children}</AppShell>
        <ItemDrawer me={me.id} />
      </WorkProvider>
    </Suspense>
  );
}
