import { LoadingPage, HeaderSkeleton, StatsSkeleton, CardGridSkeleton } from "@/components/skeletons";

export default function Loading() {
  return (
    <LoadingPage>
      <HeaderSkeleton />
      <StatsSkeleton />
      <CardGridSkeleton />
    </LoadingPage>
  );
}
