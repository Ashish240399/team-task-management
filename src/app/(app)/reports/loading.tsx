import { Skeleton } from "@/components/ui/skeleton";
import { Card } from "@/components/ui/card";
import { LoadingPage, HeaderSkeleton, StatsSkeleton, ListSkeleton } from "@/components/skeletons";

export default function Loading() {
  return (
    <LoadingPage label="Loading report">
      <HeaderSkeleton actions={0} />
      <div className="mb-6 flex flex-wrap gap-2"><Skeleton className="h-10 w-48" /><Skeleton className="h-10 w-56" /></div>
      <StatsSkeleton />
      <Card className="mb-6 gap-3 p-4"><Skeleton className="h-4 w-28" /><Skeleton className="h-10 w-full" /></Card>
      <div className="grid gap-6 lg:grid-cols-2"><ListSkeleton rows={4} /><ListSkeleton rows={4} /></div>
    </LoadingPage>
  );
}
