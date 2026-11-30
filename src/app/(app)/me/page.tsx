import { requireUser } from "@/server/auth";
import { isReadOnly } from "@/lib/domain/permissions";
import { metricsFor, userProfile } from "@/server/insights";
import { readRange } from "@/server/range";
import { ProfileView } from "@/components/reports/profile-view";

export const metadata = { title: "My performance" };

export default async function MePage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const me = await requireUser();
  const range = await readRange(await searchParams, "30d");
  const [p, metrics] = await Promise.all([userProfile(me, me.id), metricsFor(me, me.id, range.from, range.to)]);
  return <ProfileView p={p} metrics={metrics} range={range} isAdmin={me.isAdmin} readOnly={isReadOnly(me)} />;
}
