import { Skeleton } from "@/components/ui/skeleton";
import { Card } from "@/components/ui/card";
import { LoadingPage, HeaderSkeleton, ListSkeleton } from "@/components/skeletons";

export default function Loading() {
  return (
    <LoadingPage label="Loading settings">
      <HeaderSkeleton actions={0} />
      <div className="grid gap-8 lg:grid-cols-2">
        <Card className="gap-4 p-4">{Array.from({ length: 6 }, (_, i) => <div key={i} className="space-y-2"><Skeleton className="h-4 w-48" /><Skeleton className="h-10 w-32" /></div>)}</Card>
        <div className="space-y-8"><ListSkeleton rows={3} /><ListSkeleton rows={2} /></div>
      </div>
    </LoadingPage>
  );
}
