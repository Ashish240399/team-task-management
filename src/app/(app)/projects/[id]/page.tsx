import { notFound } from "next/navigation";
import { requireUser, UserError } from "@/server/auth";
import { allUsersLite, projectDetail } from "@/server/queries";
import { projectPlan, projectReport } from "@/server/insights";
import { ProjectView } from "@/components/projects/project-view";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  const { id } = await params;
  try {
    const [d, plan, report, users] = await Promise.all([projectDetail(me, id), projectPlan(me, id), projectReport(me, id), me.isAdmin ? allUsersLite() : Promise.resolve([])]);
    return <ProjectView d={d} plan={plan} report={report} users={users} me={{ id: me.id, isAdmin: me.isAdmin }} />;
  } catch (e) {
    if (e instanceof UserError) notFound();
    throw e;
  }
}
