import { requireBusinessPage } from "@/server/auth";
import { scorecard } from "@/server/insights";
import { readRange } from "@/server/range";
import { PageHeader } from "@/components/pages/section";
import { ScorecardView } from "@/components/reports/scorecard-view";
import { DateRangePicker } from "@/components/date-range";
import { dayRangeLabel } from "@/lib/format";

export const metadata = { title: "Team scorecard" };

export default async function ScorecardPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireBusinessPage();
  const r = await readRange(await searchParams, "30d");
  const sc = await scorecard(r.from, r.to);
  return (
    <>
      <PageHeader title="Team scorecard" subtitle={`Arrows compare with the previous period (${dayRangeLabel(sc.prevFrom, sc.prevTo)}). Every ratio shows how many items it’s based on (n), or why it’s empty.`} />
      <div className="mb-4"><DateRangePicker from={r.from} to={r.to} today={r.today} /></div>
      <ScorecardView sc={sc} from={r.from} to={r.to} />
    </>
  );
}
