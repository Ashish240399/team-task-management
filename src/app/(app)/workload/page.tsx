import { isReadOnly } from "@/lib/domain/permissions";
import { requireBusinessPage } from "@/server/auth";
import { personQueues, workloadNext2Weeks } from "@/server/insights";
import { PageHeader, Section } from "@/components/pages/section";
import { WorkloadBars } from "@/components/pages/workload-bars";
import { QueueBoard } from "@/components/pages/queue-board";
import { Card } from "@/components/ui/card";

export const metadata = { title: "Workload & queues" };

export default async function WorkloadPage() {
  const me = await requireBusinessPage();
  const [load, queues] = await Promise.all([workloadNext2Weeks(), personQueues()]);
  return (
    <>
      <PageHeader title="Workload & queues" subtitle="Remaining hours vs capacity for the next 2 weeks, and each person’s work queue in the order the timeline schedules it." />
      <div className="grid gap-8 lg:grid-cols-[320px_1fr]">
        <Section title="Next 2 weeks">
          <Card className="p-4"><WorkloadBars rows={load} /></Card>
        </Section>
        <Section title="Queues">
          <QueueBoard queues={queues} readOnly={isReadOnly(me)} />
        </Section>
      </div>
    </>
  );
}
