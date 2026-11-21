import { Skeleton } from "@/components/ui/skeleton";
import { LoadingPage, HeaderSkeleton, TableSkeleton } from "@/components/skeletons";

export default function Loading() {
  return (
    <LoadingPage label="Loading scorecard">
      <HeaderSkeleton actions={0} />
      <div className="mb-4 flex flex-wrap gap-2"><Skeleton className="h-10 w-80" /><Skeleton className="h-8 w-64" /></div>
      <TableSkeleton rows={6} cols={9} />
    </LoadingPage>
  );
}
