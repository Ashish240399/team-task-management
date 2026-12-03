import { requireAdminPage } from "@/server/auth";
import { assistantAvailability } from "@/server/assistant/policy";
import { AssistantView } from "@/components/assistant/assistant-view";

import { Project } from "@/server/models";

export const metadata = { title: "Admin Assistant" };
export const dynamic = "force-dynamic";

export default async function AssistantPage() {
  const me = await requireAdminPage();
  const availability = assistantAvailability();
  const projects = availability.enabled ? await Project.find({ archived: false }, { name: 1, code: 1 }).sort({ name: 1 }).lean() : [];
  return <AssistantView projects={projects.map(p => ({ id: String(p._id), name: `${p.name} (${p.code})` }))} availability={availability} adminName={me.name} />;
}
