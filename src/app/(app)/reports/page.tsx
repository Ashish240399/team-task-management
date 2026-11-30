import { canViewAll } from "@/lib/domain/permissions";
import { requireUser } from "@/server/auth";
import { allUsersLite, dailyWorkReport } from "@/server/queries";
import { getSettings } from "@/server/work";
import { PageHeader } from "@/components/pages/section";
import { DailyReportView } from "@/components/reports/daily-report";
import { workDateOf } from "@/lib/domain/time";

export const metadata = { title: "Daily report" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ user?: string; date?: string }> }) {
  const me = await requireUser();
  const sp = await searchParams;
  const { timezone } = await getSettings();
  const today = workDateOf(new Date(), timezone);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : today;
  // BUG-04: the admin can time any item, so they belong in the list too (listed after the team).
  const all = canViewAll(me) ? await allUsersLite() : [];
  const people = [...all.filter((u) => !u.roles.includes("admin")), ...all.filter((u) => u.roles.includes("admin"))];
  const targetId = canViewAll(me) ? sp.user ?? people[0]?.id ?? me.id : me.id;
  const data = await dailyWorkReport(me, targetId, date);
  return (
    <>
      <PageHeader title={canViewAll(me) ? "Daily work report" : "My day"} subtitle="Worked time, breaks and tasks — from the timer." />
      <DailyReportView data={data} people={people} today={today} />
    </>
  );
}
