import { notFound } from "next/navigation";
import { requireUser, UserError } from "@/server/auth";
import { allUsersLite, projectDetail } from "@/server/queries";
import { ProjectView } from "@/components/projects/project-view";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  const { id } = await params;
  try {
    const [d, users] = await Promise.all([projectDetail(me, id), me.isAdmin ? allUsersLite() : Promise.resolve([])]);
    return <ProjectView d={d} users={users} me={{ id: me.id, isAdmin: me.isAdmin }} />;
  } catch (e) {
    if (e instanceof UserError) notFound();
    throw e;
  }
}
