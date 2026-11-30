import { isReadOnly } from "@/lib/domain/permissions";
import { requireUser } from "@/server/auth";
import { notificationsFor } from "@/server/queries";
import { PageHeader } from "@/components/pages/section";
import { NotificationsView } from "@/components/pages/notifications-view";

export const metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const me = await requireUser();
  const items = await notificationsFor(me);
  return (
    <>
      <PageHeader title="Notifications" />
      <NotificationsView items={items} readOnly={isReadOnly(me)} />
    </>
  );
}
