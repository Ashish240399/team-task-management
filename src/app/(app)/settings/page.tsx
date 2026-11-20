import { requireAdminPage } from "@/server/auth";
import { settingsPage } from "@/server/insights";
import { PageHeader } from "@/components/pages/section";
import { SettingsView } from "@/components/pages/settings-view";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requireAdminPage();
  const d = await settingsPage();
  return (
    <>
      <PageHeader title="Settings" subtitle="Defaults for timers, planning and metrics, plus holidays and backups." />
      <SettingsView d={d} />
    </>
  );
}
