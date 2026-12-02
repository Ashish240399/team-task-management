import { canViewAll, isReadOnly } from "@/lib/domain/permissions";
import { notFound } from "next/navigation";
import { canViewApiFailures } from "@/lib/api-failures";
import { requireUser, UserError } from "@/server/auth";
import { allUsersLite, pageTitleFor, projectDetail } from "@/server/queries";
import { projectPlan, projectReport } from "@/server/insights";
import { ProjectView } from "@/components/projects/project-view";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  const title = await pageTitleFor(me, "project", (await params).id);
  return title ? { title } : {};
}

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  const { id } = await params;
  try {
    const [d, plan, report, users] = await Promise.all([projectDetail(me, id), projectPlan(me, id), projectReport(me, id), canViewAll(me) ? allUsersLite() : Promise.resolve([])]);
    return <ProjectView d={d} plan={plan} report={report} users={users} me={{ id: me.id, isAdmin: me.isAdmin, isQa: me.isQa, readOnly: isReadOnly(me), canViewApiFailures: canViewApiFailures(me, d.members.map((m) => m.id)) }} />;
  } catch (e) {
    if (e instanceof UserError) notFound();
    throw e;
  }
}
