import { canViewAll } from "@/lib/domain/permissions";
import Link from "next/link";
import { requireUser } from "@/server/auth";
import { timesheet } from "@/server/insights";
import { readRange } from "@/server/range";
import { PageHeader } from "@/components/pages/section";
import { TimesheetView } from "@/components/reports/timesheet-view";
import { DateRangePicker } from "@/components/date-range";

export const metadata = { title: "Timesheet" };

export default async function TimesheetPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; user?: string }> }) {
  const me = await requireUser();
  const sp = await searchParams;
  const r = await readRange(sp, "week");
  const ts = await timesheet(me, r.from, r.to, sp.user);
  return (
    <>
      <PageHeader title={canViewAll(me) ? "Timesheet" : "My timesheet"} subtitle="Worked hours per day from the timer and approved manual entries. Short days are highlighted." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <DateRangePicker from={r.from} to={r.to} today={r.today} />
        {sp.user && canViewAll(me) && <Link href={`/reports/timesheet?from=${r.from}&to=${r.to}`} className="text-sm font-medium text-primary hover:underline">Show everyone</Link>}
      </div>
      <TimesheetView ts={ts} isAdmin={canViewAll(me)} />
    </>
  );
}
