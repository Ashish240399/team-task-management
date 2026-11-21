import { LoadingPage, HeaderSkeleton, CardGridSkeleton, SectionTitleSkeleton } from "@/components/skeletons";

export default function Loading() {
  return (
    <LoadingPage label="Loading QA queue">
      <HeaderSkeleton actions={0} />
      <div className="space-y-8">
        <div><SectionTitleSkeleton /><CardGridSkeleton n={2} /></div>
        <div><SectionTitleSkeleton /><CardGridSkeleton n={4} /></div>
      </div>
    </LoadingPage>
  );
}
