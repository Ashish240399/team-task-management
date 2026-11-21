import { Skeleton } from "@/components/ui/skeleton";
import { LoadingPage, StatsSkeleton, ListSkeleton } from "@/components/skeletons";

export default function Loading() {
  return (
    <LoadingPage label="Loading project">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2"><Skeleton className="h-3 w-12" /><Skeleton className="h-7 w-64" /><Skeleton className="h-4 w-80 max-w-[70vw]" /></div>
        <div className="flex gap-2"><Skeleton className="h-6 w-16 rounded-full" /><Skeleton className="h-8 w-24" /><Skeleton className="h-8 w-36" /></div>
      </div>
      <StatsSkeleton n={5} />
      <div className="mb-4 flex gap-1">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-8 w-20" />)}</div>
      <ListSkeleton rows={8} />
    </LoadingPage>
  );
}
