import { LoadingPage, HeaderSkeleton, StatsSkeleton, CardGridSkeleton, ListSkeleton, SectionTitleSkeleton } from "@/components/skeletons";

export default function Loading() {
  return (
    <LoadingPage label="Loading dashboard">
      <HeaderSkeleton />
      <StatsSkeleton />
      <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
        <div className="space-y-8">
          <div><SectionTitleSkeleton /><CardGridSkeleton n={4} /></div>
          <div><SectionTitleSkeleton /><ListSkeleton rows={4} /></div>
        </div>
        <div className="space-y-8">
          <div><SectionTitleSkeleton /><ListSkeleton rows={5} avatar /></div>
          <div><SectionTitleSkeleton /><ListSkeleton rows={4} /></div>
        </div>
      </div>
    </LoadingPage>
  );
}
