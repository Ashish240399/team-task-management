import { Skeleton } from "@/components/ui/skeleton";
import { Card } from "@/components/ui/card";
import { LoadingPage, HeaderSkeleton, ListSkeleton, SectionTitleSkeleton } from "@/components/skeletons";

export default function Loading() {
  return (
    <LoadingPage label="Loading workload">
      <HeaderSkeleton actions={0} />
      <div className="grid gap-8 lg:grid-cols-[320px_1fr]">
        <div>
          <SectionTitleSkeleton />
          <Card className="gap-4 p-4">{Array.from({ length: 5 }, (_, i) => <div key={i} className="space-y-1.5"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-2 w-full rounded-full" /></div>)}</Card>
        </div>
        <div><SectionTitleSkeleton /><div className="grid gap-4 xl:grid-cols-2"><ListSkeleton rows={4} /><ListSkeleton rows={4} /></div></div>
      </div>
    </LoadingPage>
  );
}
