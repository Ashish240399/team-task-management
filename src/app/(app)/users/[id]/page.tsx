import { isReadOnly } from "@/lib/domain/permissions";
import { notFound } from "next/navigation";
import { requireBusinessPage, UserError } from "@/server/auth";
import { metricsFor, userProfile } from "@/server/insights";
import { readRange } from "@/server/range";
import { pageTitleFor } from "@/server/queries";
import { ProfileView } from "@/components/reports/profile-view";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireBusinessPage();
  const title = await pageTitleFor(me, "user", (await params).id);
  return title ? { title } : {};
}

export default async function UserProfilePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const me = await requireBusinessPage();
  const { id } = await params;
  const range = await readRange(await searchParams, "30d");
  try {
    const [p, metrics] = await Promise.all([userProfile(me, id), metricsFor(me, id, range.from, range.to)]);
    return <ProfileView p={p} metrics={metrics} range={range} isAdmin={me.isAdmin} readOnly={isReadOnly(me)} />;
  } catch (e) {
    if (e instanceof UserError) notFound();
    throw e;
  }
}
