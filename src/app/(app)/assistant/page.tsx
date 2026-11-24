import { requireAdminPage } from "@/server/auth";
import { assistantAvailability } from "@/server/assistant/policy";
import { AssistantView } from "@/components/assistant/assistant-view";

export const metadata = { title: "Admin Assistant" };
export const dynamic = "force-dynamic";

export default async function AssistantPage() {
  const me = await requireAdminPage();
  return <AssistantView availability={assistantAvailability()} adminName={me.name} />;
}
