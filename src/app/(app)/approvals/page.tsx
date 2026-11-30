import { isReadOnly } from "@/lib/domain/permissions";
import { requireBusinessPage } from "@/server/auth";
import { approvals } from "@/server/insights";
import { PageHeader } from "@/components/pages/section";
import { ApprovalsView } from "@/components/pages/approvals-view";

export const metadata = { title: "Approvals" };

export default async function ApprovalsPage() {
  const me = await requireBusinessPage();
  const d = await approvals();
  return (
    <>
      <PageHeader title="Approvals" subtitle="Review date changes, manual time, corrections, task proposals and flagged timers." />
      <ApprovalsView d={d} readOnly={isReadOnly(me)} />
    </>
  );
}
