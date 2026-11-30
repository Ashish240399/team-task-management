import { canViewAll } from "@/lib/domain/permissions";
import { FolderKanban } from "lucide-react";
import { requireUser } from "@/server/auth";
import { adminName, allUsersLite, knownRequesters, projectCards } from "@/server/queries";
import { PageHeader, Empty } from "@/components/pages/section";
import { ProjectCard } from "@/components/pages/project-card";
import { NewProjectButton } from "@/components/projects/new-project-button";

export const metadata = { title: "Projects" };

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const me = await requireUser();
  const [projects, users, sp, requesters, admin] = await Promise.all([projectCards(me), me.isAdmin ? allUsersLite() : Promise.resolve([]), searchParams, me.isAdmin ? knownRequesters() : Promise.resolve([]), adminName()]);
  return (
    <>
      <PageHeader title="Projects" subtitle={canViewAll(me) ? "All projects, earliest deadline first." : "Projects you’re a member of."} actions={me.isAdmin && <NewProjectButton users={users} autoOpen={sp.new === "1"} requesters={requesters} adminName={admin} />} />
      {projects.length ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{projects.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
      ) : (
        <Empty icon={<FolderKanban className="size-8" />} title="No projects yet" hint={me.isAdmin ? "Create your first project with a start date and deadline." : "Your team lead will add you to projects."} />
      )}
    </>
  );
}
