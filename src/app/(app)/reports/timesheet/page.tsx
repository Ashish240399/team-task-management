import { requireUser } from "@/server/auth";
import { timesheet } from "@/server/insights";
import { readRange } from "@/server/range";
import { PageHeader } from "@/components/pages/section";
import { TimesheetView } from "@/components/reports/timesheet-view";
import { DateRangePicker } from "@/components/date-range";

export const metadata = { title: "Timesheet" };

export default async function TimesheetPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const me = await requireUser();
  const r = await readRange(await searchParams, "week");
  const ts = await timesheet(me, r.from, r.to);
  return (
    <>
      <PageHeader title={me.isAdmin ? "Timesheet" : "My timesheet"} subtitle="Worked hours per day from the timer and approved manual entries. Short days are highlighted." />
      <div className="mb-4"><DateRangePicker from={r.from} to={r.to} today={r.today} /></div>
      <TimesheetView ts={ts} isAdmin={me.isAdmin} />
    </>
  );
}
