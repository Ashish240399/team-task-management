import { requireAdminPage } from "@/server/auth";
import { approvals } from "@/server/insights";
import { PageHeader } from "@/components/pages/section";
import { ApprovalsView } from "@/components/pages/approvals-view";

export const metadata = { title: "Approvals" };

export default async function ApprovalsPage() {
  await requireAdminPage();
  const d = await approvals();
  return (
    <>
      <PageHeader title="Approvals" subtitle="Manual time, corrections, proposed subtasks and timers that need a look. Nothing here counts until you approve it." />
      <ApprovalsView d={d} />
    </>
  );
}
