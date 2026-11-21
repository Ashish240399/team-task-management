import { LoadingPage, HeaderSkeleton, ListSkeleton, SectionTitleSkeleton } from "@/components/skeletons";

export default function Loading() {
  return (
    <LoadingPage label="Loading approvals">
      <HeaderSkeleton actions={0} />
      <div className="space-y-8">
        <div><SectionTitleSkeleton /><ListSkeleton rows={3} /></div>
        <div><SectionTitleSkeleton /><ListSkeleton rows={2} /></div>
      </div>
    </LoadingPage>
  );
}
