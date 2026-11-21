import { Skeleton } from "@/components/ui/skeleton";
import { LoadingPage, ListSkeleton, SectionTitleSkeleton, StatsSkeleton } from "@/components/skeletons";

export default function Loading() {
  return (
    <LoadingPage label="Loading profile">
      <div className="mb-8 flex items-center gap-4"><Skeleton className="size-14 rounded-full" /><div className="space-y-2"><Skeleton className="h-7 w-48" /><Skeleton className="h-4 w-64" /></div></div>
      <SectionTitleSkeleton />
      <StatsSkeleton n={6} />
      <div className="grid gap-8 lg:grid-cols-2"><ListSkeleton rows={3} /><ListSkeleton rows={3} /></div>
    </LoadingPage>
  );
}
