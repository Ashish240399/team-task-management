"use client";
import { useRouter } from "next/navigation";
import { ResponsiveDialog } from "@/components/work/work-provider";
import { ProposalForm } from "@/components/work/proposal-forms";
import type { SprintRow } from "@/lib/domain/sprints";

export function TaskProposalDialog({ projectId, sprints, initialSprintId, onClose }: { projectId: string; sprints: SprintRow[]; initialSprintId?: string; onClose: () => void }) {
  const router = useRouter();
  return <ResponsiveDialog panel open onOpenChange={(open) => { if (!open) onClose(); }} title="Create task for approval" description="This task will be assigned to you after admin approval. Include the work, estimate, sprint and development dates for review.">
    <ProposalForm projectId={projectId} sprints={sprints} initialSprintId={initialSprintId} onDone={() => { onClose(); router.refresh(); }} />
  </ResponsiveDialog>;
}
