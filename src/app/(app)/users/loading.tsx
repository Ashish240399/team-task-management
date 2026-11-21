import { Skeleton } from "@/components/ui/skeleton";
import { Card } from "@/components/ui/card";
import { LoadingPage, HeaderSkeleton } from "@/components/skeletons";

export default function Loading() {
  return (
    <LoadingPage label="Loading team">
      <HeaderSkeleton />
      <div className="grid gap-3 md:grid-cols-2">
        {Array.from({ length: 6 }, (_, i) => (
          <Card key={i} className="gap-3 p-4">
            <div className="flex items-center gap-3"><Skeleton className="size-10 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-4 w-24 rounded-full" /></div></div>
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-3 w-2/3" />
          </Card>
        ))}
      </div>
    </LoadingPage>
  );
}
