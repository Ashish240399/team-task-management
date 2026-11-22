import { Skeleton } from "@/components/ui/skeleton";
import { LoadingPage } from "@/components/skeletons";

export default function Loading() {
  return (
    <LoadingPage label="Loading item">
      <Skeleton className="mb-4 h-4 w-64" />
      <div className="mb-6 space-y-3 border-b pb-5">
        <Skeleton className="h-7 w-2/3" />
        <div className="flex gap-2"><Skeleton className="h-6 w-20 rounded-full" /><Skeleton className="h-6 w-16 rounded-full" /></div>
        <Skeleton className="h-10 w-48" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4"><Skeleton className="h-20 w-full" /><Skeleton className="h-9 w-full" /><Skeleton className="h-40 w-full" /></div>
        <div className="space-y-4"><Skeleton className="h-40 w-full" /><Skeleton className="h-28 w-full" /></div>
      </div>
    </LoadingPage>
  );
}
